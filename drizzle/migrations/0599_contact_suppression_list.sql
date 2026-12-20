-- Removal list: whoever asked TORAFF to remove them gets no message we start, on any channel.
-- A reply is allowed only while they wrote to us in the last 24 hours (they started the contact).
-- A plain "no" is not on this list: it only stops reminders, as before.

CREATE TABLE IF NOT EXISTS public.contact_suppressions(
  phone_key text PRIMARY KEY,
  phone text NOT NULL,
  user_id uuid,
  reason text NOT NULL DEFAULT 'removal_request',
  source_text text,
  source_message_id text,
  created_at timestamptz NOT NULL DEFAULT now(),
  created_by uuid,
  lifted_at timestamptz,
  lifted_by uuid,
  lift_confirmation text
);
CREATE INDEX IF NOT EXISTS contact_suppressions_user_idx ON public.contact_suppressions(user_id);
ALTER TABLE public.contact_suppressions ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS contact_suppressions_super_admin_read ON public.contact_suppressions;
CREATE POLICY contact_suppressions_super_admin_read ON public.contact_suppressions
  FOR SELECT TO authenticated USING (public.has_role(auth.uid(), 'super_admin'::public.app_role));

-- The last 9 digits identify a mobile number in any format (05X, 9725X, +9725X).
CREATE OR REPLACE FUNCTION public.contact_phone_key(_phone text)
RETURNS text LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE WHEN length(regexp_replace(coalesce(_phone,''),'\D','','g')) >= 9
              THEN right(regexp_replace(coalesce(_phone,''),'\D','','g'), 9) END
$$;

CREATE OR REPLACE FUNCTION public.suppress_contact(_user uuid, _phone text, _reason text, _text text, _message text, _at timestamptz DEFAULT now())
RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $$
DECLARE _key text := public.contact_phone_key(_phone);
BEGIN
  IF _key IS NULL THEN RETURN false; END IF;
  INSERT INTO public.contact_suppressions(phone_key, phone, user_id, reason, source_text, source_message_id, created_at, created_by)
  VALUES(_key, '972'||_key, _user, coalesce(_reason,'removal_request'), left(coalesce(_text,''),500), _message, coalesce(_at, now()), auth.uid())
  ON CONFLICT (phone_key) DO UPDATE
     SET reason=excluded.reason, source_text=excluded.source_text, source_message_id=excluded.source_message_id,
         created_at=excluded.created_at, created_by=excluded.created_by, user_id=coalesce(excluded.user_id, contact_suppressions.user_id),
         lifted_at=NULL, lifted_by=NULL, lift_confirmation=NULL
   WHERE contact_suppressions.lifted_at IS NOT NULL;
  RETURN true;
END $$;
REVOKE ALL ON FUNCTION public.suppress_contact(uuid,text,text,text,text,timestamptz) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.suppress_contact(uuid,text,text,text,text,timestamptz) TO service_role;

-- True when a message to this number (or this user) must not go out.
-- _allow_reply: a reply inside 24 hours after they wrote to us is allowed; a message we start never is.
CREATE OR REPLACE FUNCTION public.contact_send_blocked(_phone text, _user uuid DEFAULT NULL, _allow_reply boolean DEFAULT false)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $$
  SELECT EXISTS(
    SELECT 1 FROM public.contact_suppressions s
     WHERE s.lifted_at IS NULL
       AND (s.phone_key = public.contact_phone_key(_phone) OR (_user IS NOT NULL AND s.user_id = _user))
       AND NOT (_allow_reply AND s.user_id IS NOT NULL AND EXISTS(
         SELECT 1 FROM public.rita_live_messages m
           JOIN public.rita_live_sessions ss ON ss.id = m.session_id
          WHERE ss.user_id = s.user_id AND m.role = 'user'
            AND m.created_at > s.created_at AND m.created_at > now() - interval '24 hours'))
  )
$$;
REVOKE ALL ON FUNCTION public.contact_send_blocked(text,uuid,boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.contact_send_blocked(text,uuid,boolean) TO service_role, authenticated;

-- The broker's own words decide: a removal word puts every number of theirs on the list; a plain "no" only stops reminders.
CREATE OR REPLACE FUNCTION public.is_removal_request(_text text)
RETURNS boolean LANGUAGE sql IMMUTABLE AS $$
  SELECT coalesce(_text,'') ~* '(הסר|להסיר|תסיר|הסירו|תורידו אותי|הורידו אותי|תפסיק|הפסיקו|אל תשלח|לא לשלוח|stop|unsubscribe)'
$$;

CREATE OR REPLACE FUNCTION public.mark_broker_declined_reply(_broker uuid, _message text, _text text)
RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $$
DECLARE _removal boolean := public.is_removal_request(_text); _ph text;
BEGIN
  IF auth.role() IS DISTINCT FROM 'service_role' THEN RAISE EXCEPTION 'forbidden' USING ERRCODE='42501'; END IF;
  INSERT INTO public.broker_outreach_events(broker_id,workspace_owner_id,event_key,kind,detail)
  VALUES(_broker,_broker,'decline:'||coalesce(_message,gen_random_uuid()::text),'opt_out',jsonb_build_object('text',left(coalesce(_text,''),500),'reason',CASE WHEN _removal THEN 'removal_request' ELSE 'declined_reply' END,'inbound_message_id',_message))
  ON CONFLICT DO NOTHING;
  UPDATE public.broker_outreach_journeys
     SET opted_out_at=coalesce(opted_out_at,now()), enabled=false, cancel_requested_at=coalesce(cancel_requested_at,now())
   WHERE broker_id=_broker;
  UPDATE public.import_invitation_followups SET status='cancelled' WHERE user_id=_broker AND status IN ('scheduled','pending');
  UPDATE public.rita_scheduled_invites SET status='cancelled', result=jsonb_build_object('reason','declined_reply') WHERE user_id=_broker AND status='pending';
  IF _removal THEN
    FOR _ph IN
      SELECT p.phone FROM public.profiles p WHERE p.id=_broker AND p.phone IS NOT NULL
      UNION SELECT c.whatsapp_phone FROM public.broker_whatsapp_contacts c WHERE c.broker_id=_broker AND c.whatsapp_phone IS NOT NULL
    LOOP
      PERFORM public.suppress_contact(_broker, _ph, 'removal_request', _text, _message);
    END LOOP;
  END IF;
  INSERT INTO public.audit_logs(actor_id,action,target_table,target_id,details)
  VALUES(NULL,CASE WHEN _removal THEN 'broker_removal_request' ELSE 'broker_declined_reply' END,'profiles',_broker::text,jsonb_build_object('text',left(coalesce(_text,''),200),'message_id',_message));
  RETURN true;
END $$;
REVOKE ALL ON FUNCTION public.mark_broker_declined_reply(uuid,text,text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.mark_broker_declined_reply(uuid,text,text) TO service_role;

-- Undo a removal: Super Admin only, with the broker's explicit written and recorded request confirmed.
CREATE OR REPLACE FUNCTION public.admin_lift_contact_suppression(_user uuid, _confirmation text)
RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $$
DECLARE _n integer;
BEGIN
  IF NOT public.has_role(auth.uid(), 'super_admin'::public.app_role) THEN RAISE EXCEPTION 'forbidden' USING ERRCODE='42501'; END IF;
  IF length(btrim(coalesce(_confirmation,''))) < 10 THEN RAISE EXCEPTION 'confirmation_required' USING ERRCODE='22023'; END IF;
  UPDATE public.contact_suppressions
     SET lifted_at=now(), lifted_by=auth.uid(), lift_confirmation=left(_confirmation,500)
   WHERE user_id=_user AND lifted_at IS NULL;
  GET DIAGNOSTICS _n = ROW_COUNT;
  UPDATE public.broker_outreach_events SET detail = coalesce(detail,'{}'::jsonb) || jsonb_build_object('lifted_at', now(), 'lifted_by', auth.uid())
   WHERE broker_id=_user AND kind='opt_out' AND (detail->>'lifted_at') IS NULL;
  UPDATE public.broker_outreach_journeys SET opted_out_at=NULL, cancel_requested_at=NULL WHERE broker_id=_user;
  INSERT INTO public.audit_logs(actor_id,action,target_table,target_id,details)
  VALUES(auth.uid(),'super_admin.contact_suppression_lifted','profiles',_user::text,jsonb_build_object('numbers',_n,'confirmation',left(_confirmation,500)));
  RETURN _n;
END $$;
REVOKE ALL ON FUNCTION public.admin_lift_contact_suppression(uuid,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_lift_contact_suppression(uuid,text) TO authenticated;

-- Backfill: every removal request already received goes on the list, at the time it arrived.
DO $$
DECLARE r record; _ph text; _n int := 0;
BEGIN
  FOR r IN
    SELECT DISTINCT ON (e.broker_id) e.broker_id, e.created_at, e.detail
      FROM public.broker_outreach_events e
     WHERE e.kind='opt_out' AND (e.detail->>'lifted_at') IS NULL AND public.is_removal_request(e.detail->>'text')
     ORDER BY e.broker_id, e.created_at
  LOOP
    FOR _ph IN
      SELECT p.phone FROM public.profiles p WHERE p.id=r.broker_id AND p.phone IS NOT NULL
      UNION SELECT c.whatsapp_phone FROM public.broker_whatsapp_contacts c WHERE c.broker_id=r.broker_id AND c.whatsapp_phone IS NOT NULL
    LOOP
      PERFORM public.suppress_contact(r.broker_id, _ph, 'removal_request', r.detail->>'text', r.detail->>'inbound_message_id', r.created_at);
    END LOOP;
    UPDATE public.broker_outreach_events SET detail = detail || jsonb_build_object('reason','removal_request')
     WHERE broker_id=r.broker_id AND kind='opt_out' AND public.is_removal_request(detail->>'text');
    _n := _n + 1;
  END LOOP;
  INSERT INTO public.audit_logs(actor_id,action,target_table,target_id,details)
  VALUES(NULL,'contact_suppression_backfill','contact_suppressions',NULL,jsonb_build_object('brokers',_n));
END $$;

INSERT INTO public.deploy_migrations_applied(name) VALUES ('20261220340000_contact_suppression_list') ON CONFLICT DO NOTHING;
