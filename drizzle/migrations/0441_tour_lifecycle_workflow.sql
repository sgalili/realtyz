ALTER TABLE public.property_tours
  ADD COLUMN IF NOT EXISTS lead_id uuid,
  ADD COLUMN IF NOT EXISTS ends_at timestamptz,
  ADD COLUMN IF NOT EXISTS location text,
  ADD COLUMN IF NOT EXISTS lifecycle_stage text NOT NULL DEFAULT 'scheduled',
  ADD COLUMN IF NOT EXISTS reminder_minutes integer[] NOT NULL DEFAULT '{60,1440}',
  ADD COLUMN IF NOT EXISTS google_sync_status text,
  ADD COLUMN IF NOT EXISTS google_synced_at timestamptz;

CREATE INDEX IF NOT EXISTS property_tours_lead_idx ON public.property_tours(lead_id);

CREATE OR REPLACE FUNCTION public.validate_tour_lifecycle_stage()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF NEW.lifecycle_stage NOT IN ('scheduled','invite_sent','agreement_sent','agreement_signed','completed','follow_up') THEN
    RAISE EXCEPTION 'invalid tour lifecycle stage %', NEW.lifecycle_stage;
  END IF;
  IF NEW.lead_id IS NULL AND NEW.metadata ? 'lead_id' AND (NEW.metadata->>'lead_id') ~ '^[0-9a-f-]{36}$' THEN
    NEW.lead_id := (NEW.metadata->>'lead_id')::uuid;
  END IF;
  IF NEW.ends_at IS NULL AND NEW.scheduled_at IS NOT NULL THEN
    NEW.ends_at := NEW.scheduled_at + interval '45 minutes';
  END IF;
  IF NEW.location IS NULL THEN NEW.location := NEW.property_address; END IF;
  IF NEW.lifecycle_stage = 'completed' AND NEW.status IN ('pending','confirmed') THEN NEW.status := 'completed'; END IF;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS trg_validate_tour_lifecycle ON public.property_tours;
CREATE TRIGGER trg_validate_tour_lifecycle BEFORE INSERT OR UPDATE ON public.property_tours
  FOR EACH ROW EXECUTE FUNCTION public.validate_tour_lifecycle_stage();

CREATE OR REPLACE FUNCTION public.tour_stage_label(_s text) RETURNS text LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE _s WHEN 'scheduled' THEN 'תואם' WHEN 'invite_sent' THEN 'נשלחה הזמנה' WHEN 'agreement_sent' THEN 'נשלח הסכם'
    WHEN 'agreement_signed' THEN 'נחתם הסכם' WHEN 'completed' THEN 'בוצע סיור' WHEN 'follow_up' THEN 'נדרש פולואפ' ELSE _s END
$$;

CREATE OR REPLACE FUNCTION public.log_property_tour_lifecycle()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  _action text; _content text;
  _when text := to_char(NEW.scheduled_at AT TIME ZONE coalesce(NEW.timezone,'Asia/Jerusalem'), 'DD/MM/YYYY HH24:MI');
  _where text := coalesce(NEW.property_address, NEW.property_title, 'נכס');
BEGIN
  IF TG_OP = 'INSERT' THEN
    _action := 'tour_scheduled';
    _content := 'תיאום סיור: ' || _where || ', ' || _when;
  ELSIF NEW.lifecycle_stage IS DISTINCT FROM OLD.lifecycle_stage THEN
    _action := 'tour_stage_changed';
    _content := 'סטטוס סיור: ' || public.tour_stage_label(NEW.lifecycle_stage) || ' (' || _where || ')';
  ELSIF NEW.scheduled_at IS DISTINCT FROM OLD.scheduled_at THEN
    _action := 'tour_rescheduled';
    _content := 'מועד הסיור עודכן: ' || _where || ', ' || _when;
  ELSIF NEW.status = 'cancelled' AND OLD.status IS DISTINCT FROM 'cancelled' THEN
    _action := 'tour_cancelled';
    _content := 'הסיור בוטל: ' || _where;
  ELSE
    RETURN NEW;
  END IF;
  INSERT INTO public.interaction_activity_log (user_id, workspace_owner_id, thread_key, platform, action_type, actor_type, actor_label, content, metadata)
  VALUES (NEW.owner_id, NEW.owner_id,
    CASE WHEN NEW.lead_id IS NOT NULL THEN 'lead:' || NEW.lead_id ELSE 'owner:' || NEW.owner_id END,
    'internal', _action, CASE WHEN NEW.metadata->>'source' = 'rita' THEN 'ai' ELSE 'system' END,
    CASE WHEN NEW.metadata->>'source' = 'rita' THEN 'ריטה' ELSE 'מערכת' END, _content,
    jsonb_build_object('lead_id', NEW.lead_id, 'listing_id', NEW.listing_id, 'tour_id', NEW.id,
      'lifecycle_stage', NEW.lifecycle_stage, 'scheduled_at', NEW.scheduled_at, 'addresses', NEW.metadata->'addresses'));

  IF TG_OP = 'INSERT' AND NEW.scheduled_at > now() THEN
    INSERT INTO public.scheduled_items (user_id, workspace_owner_id, title, content, item_type, channel, status, scheduled_for, metadata)
    VALUES
      (NEW.owner_id, NEW.owner_id, 'תזכורת: סיור ' || _where, coalesce(NEW.client_name,'') || ' ' || _when, 'task', 'internal', 'pending',
        greatest(now(), NEW.scheduled_at - interval '1 hour'),
        jsonb_build_object('lead_id', NEW.lead_id, 'listing_id', NEW.listing_id, 'tour_id', NEW.id, 'action_type', 'tour_reminder', 'priority', 'high', 'calendar_sync', false, 'source', 'tour_lifecycle')),
      (NEW.owner_id, NEW.owner_id, 'עדכון משוב לאחר סיור ' || _where, 'לעדכן משוב לקוח ולהחליט על המשך', 'task', 'internal', 'pending',
        coalesce(NEW.ends_at, NEW.scheduled_at + interval '45 minutes') + interval '30 minutes',
        jsonb_build_object('lead_id', NEW.lead_id, 'listing_id', NEW.listing_id, 'tour_id', NEW.id, 'action_type', 'tour_feedback', 'priority', 'medium', 'calendar_sync', false, 'source', 'tour_lifecycle'));
  END IF;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS trg_log_property_tour_lifecycle ON public.property_tours;
CREATE TRIGGER trg_log_property_tour_lifecycle AFTER INSERT OR UPDATE ON public.property_tours
  FOR EACH ROW EXECUTE FUNCTION public.log_property_tour_lifecycle();

CREATE OR REPLACE FUNCTION public.advance_tour_from_agreement()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _stage text;
BEGIN
  IF NEW.lead_id IS NULL OR NEW.template_key IS DISTINCT FROM 'tour_agreement' THEN RETURN NEW; END IF;
  IF NEW.status = 'signed' OR NEW.signed_at IS NOT NULL THEN _stage := 'agreement_signed';
  ELSIF NEW.sent_at IS NOT NULL THEN _stage := 'agreement_sent';
  ELSE RETURN NEW; END IF;
  UPDATE public.property_tours t SET lifecycle_stage = _stage
   WHERE t.lead_id = NEW.lead_id AND t.owner_id = NEW.workspace_owner_id
     AND t.status <> 'cancelled'
     AND t.lifecycle_stage IN ('scheduled','invite_sent', CASE WHEN _stage = 'agreement_signed' THEN 'agreement_sent' END)
     AND t.lifecycle_stage <> _stage;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS trg_advance_tour_from_agreement ON public.closing_documents;
CREATE TRIGGER trg_advance_tour_from_agreement AFTER INSERT OR UPDATE OF status, sent_at, signed_at ON public.closing_documents
  FOR EACH ROW EXECUTE FUNCTION public.advance_tour_from_agreement();

REVOKE EXECUTE ON FUNCTION public.log_property_tour_lifecycle() FROM public, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.advance_tour_from_agreement() FROM public, anon, authenticated;