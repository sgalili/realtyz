CREATE TABLE public.personal_whatsapp_trials (
 user_id uuid PRIMARY KEY, workspace_owner_id uuid NOT NULL, phone text NOT NULL UNIQUE CHECK(phone ~ '^9725[0-9]{8}$'),
 started_at timestamptz NOT NULL DEFAULT now(), expires_at timestamptz NOT NULL DEFAULT (now()+interval '3 days'),
 status text NOT NULL DEFAULT 'active' CHECK(status IN('active','converted','deleting','deleted')),
 messages_used integer NOT NULL DEFAULT 0 CHECK(messages_used BETWEEN 0 AND 25), instance_id text,
 provision_lease_until timestamptz, cleanup_lease_until timestamptz, next_cleanup_at timestamptz NOT NULL DEFAULT now(), cleanup_error text,
 admin_notified_at timestamptz, admin_notify_error text, admin_notify_attempt_at timestamptz,
 CHECK(workspace_owner_id=user_id)
);
GRANT SELECT ON public.personal_whatsapp_trials TO authenticated; GRANT ALL ON public.personal_whatsapp_trials TO service_role;
ALTER TABLE public.personal_whatsapp_trials ENABLE ROW LEVEL SECURITY;
CREATE POLICY personal_wa_trial_owner_read ON public.personal_whatsapp_trials FOR SELECT TO authenticated USING(user_id=(SELECT auth.uid()));
CREATE INDEX personal_wa_trial_due ON public.personal_whatsapp_trials(expires_at,next_cleanup_at) WHERE status IN('active','deleting');
CREATE UNIQUE INDEX personal_wa_trial_instance ON public.personal_whatsapp_trials(instance_id) WHERE instance_id IS NOT NULL;
COMMENT ON TABLE public.personal_whatsapp_trials IS 'Permanent anti-abuse account and phone claims; never purge when deleting an account. Credentials stay in protected workspace settings.';
CREATE FUNCTION public.personal_wa_subscription_active(_owner uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$ SELECT EXISTS(SELECT 1 FROM public.grow_subscription_entitlements WHERE user_id=_owner AND workspace_owner_id=_owner AND plan_code='personal_whatsapp_monthly' AND expires_at>now()) $$;
CREATE FUNCTION public.begin_personal_wa_trial(_owner uuid,_phone text) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE t public.personal_whatsapp_trials;
BEGIN
 IF auth.role() IS DISTINCT FROM 'service_role' OR _phone !~ '^9725[0-9]{8}$' OR NOT EXISTS(SELECT 1 FROM public.profiles WHERE id=_owner) THEN RAISE EXCEPTION 'forbidden'; END IF;
 IF public.personal_wa_subscription_active(_owner) THEN RETURN true; END IF;
 PERFORM pg_advisory_xact_lock(hashtext('personal_wa_trial:'||_owner));
 SELECT * INTO t FROM public.personal_whatsapp_trials WHERE user_id=_owner FOR UPDATE;
 IF FOUND THEN RETURN t.phone=_phone AND t.status='active' AND t.expires_at>now(); END IF;
 INSERT INTO public.personal_whatsapp_trials(user_id,workspace_owner_id,phone) VALUES(_owner,_owner,_phone) ON CONFLICT DO NOTHING;
 RETURN FOUND;
END $$;
CREATE FUNCTION public.personal_wa_access(_owner uuid,_instance text DEFAULT NULL,_consume boolean DEFAULT false) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE t public.personal_whatsapp_trials;
BEGIN
 IF auth.role() IS DISTINCT FROM 'service_role' THEN RAISE EXCEPTION 'forbidden'; END IF;
 SELECT * INTO t FROM public.personal_whatsapp_trials WHERE user_id=_owner FOR UPDATE;
 IF t.status='deleting' THEN RETURN false; END IF;
 IF public.personal_wa_subscription_active(_owner) THEN
  UPDATE public.personal_whatsapp_trials SET status='converted' WHERE user_id=_owner AND status='active'; RETURN true;
 END IF;
 IF t.user_id IS NULL OR t.status<>'active' OR t.expires_at<=now() OR (_instance IS NOT NULL AND t.instance_id IS DISTINCT FROM _instance) THEN RETURN false; END IF;
 IF _consume THEN
  IF t.messages_used>=25 THEN RETURN false; END IF;
  UPDATE public.personal_whatsapp_trials SET messages_used=messages_used+1 WHERE user_id=_owner;
 END IF;
 RETURN true;
END $$;
CREATE FUNCTION public.claim_personal_wa_trial_provision(_owner uuid) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
 IF auth.role() IS DISTINCT FROM 'service_role' THEN RAISE EXCEPTION 'forbidden'; END IF;
 UPDATE public.personal_whatsapp_trials SET provision_lease_until=now()+interval '90 seconds' WHERE user_id=_owner AND status='active' AND expires_at>now() AND (provision_lease_until IS NULL OR provision_lease_until<now()); RETURN FOUND;
END $$;
CREATE FUNCTION public.claim_personal_wa_trial_cleanup() RETURNS SETOF public.personal_whatsapp_trials LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE t public.personal_whatsapp_trials;
BEGIN
 IF auth.role() IS DISTINCT FROM 'service_role' THEN RAISE EXCEPTION 'forbidden'; END IF;
 FOR t IN SELECT * FROM public.personal_whatsapp_trials WHERE status IN('active','deleting') AND expires_at<=now() AND next_cleanup_at<=now() AND (cleanup_lease_until IS NULL OR cleanup_lease_until<now()) ORDER BY expires_at LIMIT 10 FOR UPDATE SKIP LOCKED LOOP
  IF public.personal_wa_subscription_active(t.user_id) THEN UPDATE public.personal_whatsapp_trials SET status='converted',cleanup_lease_until=NULL WHERE user_id=t.user_id; CONTINUE; END IF;
  UPDATE public.personal_whatsapp_trials SET status='deleting',cleanup_lease_until=now()+interval '90 seconds' WHERE user_id=t.user_id RETURNING * INTO t;
  UPDATE public.workspace_whatsapp_settings SET qr_status='disconnected',last_checked_at=now() WHERE workspace_owner_id=t.user_id AND green_api_instance_id=t.instance_id;
  RETURN NEXT t;
 END LOOP;
END $$;
CREATE OR REPLACE FUNCTION public.claim_personal_wa_job(_instance text) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE s public.personal_whatsapp_campaign_limits; q public.campaign_activity_queue; today date:=(now() AT TIME ZONE 'Asia/Jerusalem')::date; next_day timestamptz;
BEGIN
 IF auth.role() IS DISTINCT FROM 'service_role' THEN RAISE EXCEPTION 'forbidden'; END IF;
 SELECT * INTO s FROM public.personal_whatsapp_campaign_limits WHERE instance_id=_instance FOR UPDATE;
 IF NOT FOUND OR s.paused OR s.next_send_at>now() THEN RETURN NULL; END IF;
 IF EXISTS(SELECT 1 FROM public.campaign_activity_queue WHERE wa_instance_id=_instance AND status='processing') THEN UPDATE public.personal_whatsapp_campaign_limits SET paused=true,pause_reason='uncertain_delivery_review',updated_at=now() WHERE instance_id=_instance; RETURN NULL; END IF;
 IF s.day<>today THEN UPDATE public.personal_whatsapp_campaign_limits SET day=today,attempts=0,status_attempts=0 WHERE instance_id=_instance RETURNING * INTO s; END IF;
 SELECT * INTO q FROM public.campaign_activity_queue WHERE wa_instance_id=_instance AND status='pending' AND scheduled_for<=now() ORDER BY scheduled_for,id LIMIT 1 FOR UPDATE;
 IF NOT FOUND THEN RETURN NULL; END IF;
 IF s.attempts>=20 OR (q.payload->>'wa_kind'='status' AND s.status_attempts>=3) THEN
  next_day:=((today+1)::timestamp+interval '9 hours') AT TIME ZONE 'Asia/Jerusalem';
  UPDATE public.campaign_activity_queue SET scheduled_for=greatest(scheduled_for,next_day) WHERE wa_instance_id=_instance AND status='pending' AND (s.attempts>=20 OR payload->>'wa_kind'='status'); RETURN NULL;
 END IF;
 IF NOT EXISTS(SELECT 1 FROM public.workspace_whatsapp_settings w WHERE w.workspace_owner_id=q.workspace_owner_id AND w.green_api_instance_id=_instance AND w.connection_type='qr_session' AND w.qr_status='connected') THEN UPDATE public.personal_whatsapp_campaign_limits SET paused=true,pause_reason='connection_changed',updated_at=now() WHERE instance_id=_instance; RETURN NULL; END IF;
 IF NOT public.personal_wa_access(q.workspace_owner_id,_instance,true) THEN UPDATE public.personal_whatsapp_campaign_limits SET paused=true,pause_reason='trial_expired_or_limit',updated_at=now() WHERE instance_id=_instance; RETURN NULL; END IF;
 UPDATE public.personal_whatsapp_campaign_limits SET attempts=attempts+1,status_attempts=status_attempts+(CASE WHEN q.payload->>'wa_kind'='status' THEN 1 ELSE 0 END),next_send_at=now()+make_interval(secs=>120+floor(random()*181)::integer),updated_at=now() WHERE instance_id=_instance;
 UPDATE public.campaign_activity_queue SET status='processing',processed_at=now(),attempts=attempts+1,claimed_by=gen_random_uuid(),claim_expires_at=now()+interval '2 minutes' WHERE id=q.id RETURNING * INTO q;
 RETURN to_jsonb(q);
END $$;
CREATE FUNCTION public.guard_personal_wa_trial_enqueue() RETURNS trigger LANGUAGE plpgsql SET search_path=public AS $$ BEGIN
 IF NEW.wa_instance_id IS NOT NULL AND NOT public.personal_wa_access(NEW.workspace_owner_id,NEW.wa_instance_id,false) THEN RAISE EXCEPTION 'Personal WhatsApp trial expired or subscription required'; END IF; RETURN NEW;
END $$;
CREATE TRIGGER guard_personal_wa_trial_enqueue BEFORE INSERT ON public.campaign_activity_queue FOR EACH ROW EXECUTE FUNCTION public.guard_personal_wa_trial_enqueue();
DO $$ DECLARE f record; BEGIN FOR f IN SELECT p.oid::regprocedure sig FROM pg_proc p WHERE p.pronamespace='public'::regnamespace AND p.proname IN('personal_wa_subscription_active','begin_personal_wa_trial','personal_wa_access','claim_personal_wa_trial_provision','claim_personal_wa_trial_cleanup','guard_personal_wa_trial_enqueue') LOOP EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC,anon,authenticated',f.sig); EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO service_role',f.sig); END LOOP; END $$;