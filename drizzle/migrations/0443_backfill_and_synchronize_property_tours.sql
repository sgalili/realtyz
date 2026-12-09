CREATE OR REPLACE FUNCTION public.on_scheduled_item_calendar_sync()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $function$
BEGIN
  IF NEW.metadata->>'calendar_sync' = 'false' THEN
    RETURN NEW;
  END IF;
  IF TG_OP = 'INSERT' THEN
    IF NEW.scheduled_for IS NOT NULL THEN
      PERFORM public.enqueue_calendar_autosync('scheduled_items', NEW.id);
    END IF;
  ELSIF OLD.scheduled_for IS DISTINCT FROM NEW.scheduled_for
     OR OLD.title IS DISTINCT FROM NEW.title
     OR OLD.content IS DISTINCT FROM NEW.content
     OR OLD.item_type IS DISTINCT FROM NEW.item_type
     OR OLD.status IS DISTINCT FROM NEW.status THEN
    PERFORM public.enqueue_calendar_autosync('scheduled_items', NEW.id);
  END IF;
  RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION public.on_property_tour_calendar_sync()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $function$
BEGIN
  IF NEW.scheduled_at IS NULL THEN
    RETURN NEW;
  END IF;
  IF TG_OP = 'INSERT' THEN
    IF lower(coalesce(NEW.status, '')) NOT IN ('cancelled', 'canceled') THEN
      PERFORM public.enqueue_calendar_autosync('property_tours', NEW.id);
    END IF;
    RETURN NEW;
  END IF;
  IF lower(coalesce(NEW.status, '')) IN ('cancelled', 'canceled')
     OR (lower(coalesce(OLD.status, '')) IN ('cancelled', 'canceled')
         AND lower(coalesce(NEW.status, '')) NOT IN ('cancelled', 'canceled'))
     OR OLD.scheduled_at IS DISTINCT FROM NEW.scheduled_at
     OR OLD.ends_at IS DISTINCT FROM NEW.ends_at
     OR OLD.location IS DISTINCT FROM NEW.location
     OR OLD.property_title IS DISTINCT FROM NEW.property_title
     OR OLD.property_address IS DISTINCT FROM NEW.property_address
     OR OLD.client_name IS DISTINCT FROM NEW.client_name
     OR OLD.client_phone IS DISTINCT FROM NEW.client_phone
     OR OLD.notes IS DISTINCT FROM NEW.notes
     OR OLD.status IS DISTINCT FROM NEW.status THEN
    PERFORM public.enqueue_calendar_autosync('property_tours', NEW.id);
  END IF;
  RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION public.log_property_tour_lifecycle()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $function$
DECLARE
  _action text;
  _content text;
  _when text := to_char(NEW.scheduled_at AT TIME ZONE coalesce(NEW.timezone, 'Asia/Jerusalem'), 'DD/MM/YYYY HH24:MI');
  _where text := coalesce(NEW.property_address, NEW.property_title, 'נכס');
  _legacy_id uuid;
  _logged boolean := false;
  _actor text := CASE WHEN NEW.metadata->>'source' = 'rita' THEN 'ai' ELSE 'system' END;
  _actor_label text := CASE WHEN NEW.metadata->>'source' = 'rita' THEN 'ריטה' ELSE 'מערכת' END;
  _metadata jsonb;
BEGIN
  _metadata := jsonb_build_object(
    'lead_id', NEW.lead_id,
    'listing_id', NEW.listing_id,
    'tour_id', NEW.id,
    'lifecycle_stage', NEW.lifecycle_stage,
    'scheduled_at', NEW.scheduled_at,
    'addresses', NEW.metadata->'addresses'
  );

  IF TG_OP = 'INSERT' THEN
    _action := 'tour_scheduled';
    _content := 'תיאום סיור: ' || _where || ', ' || _when;
    IF (NEW.metadata->>'legacy_activity_id') ~ '^[0-9a-fA-F-]{36}$' THEN
      _legacy_id := (NEW.metadata->>'legacy_activity_id')::uuid;
      UPDATE public.interaction_activity_log
      SET platform = 'internal',
          action_type = _action,
          actor_type = _actor,
          actor_label = _actor_label,
          content = _content,
          metadata = coalesce(metadata, '{}'::jsonb) || _metadata
      WHERE id = _legacy_id
        AND thread_key = CASE WHEN NEW.lead_id IS NOT NULL THEN 'lead:' || NEW.lead_id ELSE 'owner:' || NEW.owner_id END;
      _logged := FOUND;
    END IF;
  ELSIF NEW.status = 'cancelled' AND OLD.status IS DISTINCT FROM 'cancelled' THEN
    _action := 'tour_cancelled';
    _content := 'הסיור בוטל: ' || _where;
  ELSIF NEW.lifecycle_stage IS DISTINCT FROM OLD.lifecycle_stage THEN
    _action := 'tour_stage_changed';
    _content := 'סטטוס סיור: ' || public.tour_stage_label(NEW.lifecycle_stage) || ' (' || _where || ')';
  ELSIF NEW.scheduled_at IS DISTINCT FROM OLD.scheduled_at THEN
    _action := 'tour_rescheduled';
    _content := 'מועד הסיור עודכן: ' || _where || ', ' || _when;
  END IF;

  IF _action IS NOT NULL AND NOT _logged THEN
    INSERT INTO public.interaction_activity_log (
      user_id, workspace_owner_id, thread_key, platform, action_type,
      actor_type, actor_label, content, metadata
    ) VALUES (
      NEW.owner_id, NEW.owner_id,
      CASE WHEN NEW.lead_id IS NOT NULL THEN 'lead:' || NEW.lead_id ELSE 'owner:' || NEW.owner_id END,
      'internal', _action, _actor, _actor_label, _content, _metadata
    );
  END IF;

  IF lower(coalesce(NEW.status, '')) IN ('cancelled', 'canceled') THEN
    UPDATE public.scheduled_items
    SET status = 'cancelled'
    WHERE metadata->>'tour_id' = NEW.id::text
      AND metadata->>'action_type' IN ('tour_reminder', 'tour_feedback')
      AND status <> 'cancelled';
  ELSIF NEW.scheduled_at > now()
    AND (TG_OP = 'INSERT'
      OR OLD.scheduled_at IS DISTINCT FROM NEW.scheduled_at
      OR OLD.ends_at IS DISTINCT FROM NEW.ends_at
      OR OLD.property_address IS DISTINCT FROM NEW.property_address
      OR OLD.client_name IS DISTINCT FROM NEW.client_name
      OR OLD.status IS DISTINCT FROM NEW.status) THEN
    UPDATE public.scheduled_items
    SET title = 'תזכורת: סיור ' || _where,
        content = coalesce(NEW.client_name, '') || ' ' || _when,
        scheduled_for = greatest(now(), NEW.scheduled_at - interval '1 hour'),
        status = CASE WHEN status = 'cancelled' THEN 'pending' ELSE status END,
        metadata = metadata || jsonb_build_object('calendar_sync', false, 'lead_id', NEW.lead_id, 'listing_id', NEW.listing_id)
    WHERE metadata->>'tour_id' = NEW.id::text
      AND metadata->>'action_type' = 'tour_reminder';

    UPDATE public.scheduled_items
    SET title = 'עדכון משוב לאחר סיור ' || _where,
        content = 'לעדכן משוב לקוח ולהחליט על המשך',
        scheduled_for = coalesce(NEW.ends_at, NEW.scheduled_at + interval '45 minutes') + interval '30 minutes',
        status = CASE WHEN status = 'cancelled' THEN 'pending' ELSE status END,
        metadata = metadata || jsonb_build_object('calendar_sync', false, 'lead_id', NEW.lead_id, 'listing_id', NEW.listing_id)
    WHERE metadata->>'tour_id' = NEW.id::text
      AND metadata->>'action_type' = 'tour_feedback';

    INSERT INTO public.scheduled_items (
      user_id, workspace_owner_id, title, content, item_type, channel,
      status, scheduled_for, metadata
    )
    SELECT NEW.owner_id, NEW.owner_id, 'תזכורת: סיור ' || _where,
      coalesce(NEW.client_name, '') || ' ' || _when,
      'task', 'internal', 'pending', greatest(now(), NEW.scheduled_at - interval '1 hour'),
      jsonb_build_object(
        'lead_id', NEW.lead_id, 'listing_id', NEW.listing_id, 'tour_id', NEW.id,
        'action_type', 'tour_reminder', 'priority', 'high',
        'calendar_sync', false, 'source', 'tour_lifecycle'
      )
    WHERE NOT EXISTS (
      SELECT 1 FROM public.scheduled_items
      WHERE metadata->>'tour_id' = NEW.id::text
        AND metadata->>'action_type' = 'tour_reminder'
    );

    INSERT INTO public.scheduled_items (
      user_id, workspace_owner_id, title, content, item_type, channel,
      status, scheduled_for, metadata
    )
    SELECT NEW.owner_id, NEW.owner_id, 'עדכון משוב לאחר סיור ' || _where,
      'לעדכן משוב לקוח ולהחליט על המשך',
      'task', 'internal', 'pending',
      coalesce(NEW.ends_at, NEW.scheduled_at + interval '45 minutes') + interval '30 minutes',
      jsonb_build_object(
        'lead_id', NEW.lead_id, 'listing_id', NEW.listing_id, 'tour_id', NEW.id,
        'action_type', 'tour_feedback', 'priority', 'medium',
        'calendar_sync', false, 'source', 'tour_lifecycle'
      )
    WHERE NOT EXISTS (
      SELECT 1 FROM public.scheduled_items
      WHERE metadata->>'tour_id' = NEW.id::text
        AND metadata->>'action_type' = 'tour_feedback'
    );
  END IF;
  RETURN NEW;
END;
$function$;

DO $backfill$
DECLARE
  _lead public.leads%ROWTYPE;
  _starts_at timestamptz := '2026-12-10 13:24:00+02'::timestamptz;
  _tour_id uuid;
  _client_name text;
  _client_phone text;
BEGIN
  SELECT * INTO _lead
  FROM public.leads
  WHERE id = 'aac0b007-90ad-5206-86be-1cb2fb0244f3'::uuid
    AND workspace_owner_id = '476f8cdf-6db3-4671-b702-d1304a48b7ef'::uuid;

  IF NOT FOUND THEN
    RETURN;
  END IF;

  _client_name := coalesce(
    nullif(_lead.preferences#>>'{crm_import,data,שם מלא}', ''),
    'נועה עמנואל אזרזר'
  );
  _client_phone := coalesce(
    nullif(_lead.preferences#>>'{crm_import,data,טלפון}', ''),
    nullif(_lead.phone_number, ''),
    ''
  );

  SELECT id INTO _tour_id
  FROM public.property_tours
  WHERE lead_id = _lead.id
    AND scheduled_at = _starts_at
    AND status NOT IN ('cancelled', 'canceled')
  ORDER BY created_at DESC
  LIMIT 1;

  IF _tour_id IS NULL THEN
    INSERT INTO public.property_tours (
      owner_id, lead_id, client_name, client_phone, client_email,
      scheduled_at, ends_at, timezone, property_title, property_address,
      location, notes, status, lifecycle_stage, metadata
    ) VALUES (
      _lead.workspace_owner_id, _lead.id, _client_name, _client_phone, _lead.email,
      _starts_at, _starts_at + interval '45 minutes', 'Asia/Jerusalem',
      'סיור בשני נכסים', 'רבי עקיבא 26, ההסתדרות 77',
      'רבי עקיבא 26, ההסתדרות 77',
      'הושלם מתיעוד תיאום הסיור הקיים',
      'confirmed', 'scheduled',
      jsonb_build_object(
        'lead_id', _lead.id,
        'addresses', jsonb_build_array('רבי עקיבא 26', 'ההסתדרות 77'),
        'source', 'legacy_backfill',
        'legacy_activity_id', '18f420cf-abbf-46e0-8765-d5fbe5c708b9',
        'original_evidence', 'נקבע סיור בנכס ברחוב עקיבא 26 ובנכס ברחוב ההסתדרות 77 מחר בשעה 13:24'
      )
    )
    RETURNING id INTO _tour_id;
  END IF;

  UPDATE public.interaction_activity_log
  SET platform = 'internal',
      action_type = 'tour_scheduled',
      actor_type = 'system',
      actor_label = 'מערכת',
      content = 'תיאום סיור: רבי עקיבא 26, ההסתדרות 77, 10/12/2026 13:24',
      metadata = coalesce(metadata, '{}'::jsonb) || jsonb_build_object(
        'lead_id', _lead.id,
        'tour_id', _tour_id,
        'lifecycle_stage', 'scheduled',
        'scheduled_at', _starts_at,
        'addresses', jsonb_build_array('רבי עקיבא 26', 'ההסתדרות 77')
      )
  WHERE id = '18f420cf-abbf-46e0-8765-d5fbe5c708b9'::uuid
    AND thread_key = 'lead:' || _lead.id::text;
END
$backfill$;