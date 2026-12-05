ALTER TABLE public.personal_whatsapp_trials ADD COLUMN activated_at timestamptz;
UPDATE public.personal_whatsapp_trials t SET activated_at=t.started_at WHERE t.messages_used>0 OR t.status<>'active' OR EXISTS(SELECT 1 FROM public.workspace_whatsapp_settings w WHERE w.workspace_owner_id=t.user_id AND w.green_api_instance_id=t.instance_id AND w.qr_status='connected' AND w.qr_phone=t.phone);
CREATE OR REPLACE FUNCTION public.begin_personal_wa_trial(_owner uuid,_phone text) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$ DECLARE t public.personal_whatsapp_trials; BEGIN
IF auth.role() IS DISTINCT FROM 'service_role' OR _phone !~ '^9725[0-9]{8}$' OR NOT EXISTS(SELECT 1 FROM public.profiles WHERE id=_owner) THEN RAISE EXCEPTION 'forbidden'; END IF;
IF public.personal_wa_subscription_active(_owner) THEN RETURN true; END IF;
PERFORM pg_advisory_xact_lock(hashtext('personal_wa_trial:'||_owner)); SELECT * INTO t FROM public.personal_whatsapp_trials WHERE user_id=_owner FOR UPDATE;
IF FOUND THEN RETURN t.phone=_phone AND t.status='active' AND (t.activated_at IS NULL OR t.expires_at>now()); END IF;
INSERT INTO public.personal_whatsapp_trials(user_id,workspace_owner_id,phone) VALUES(_owner,_owner,_phone) ON CONFLICT DO NOTHING; RETURN FOUND; END $$;
CREATE OR REPLACE FUNCTION public.personal_wa_access(_owner uuid,_instance text DEFAULT NULL,_consume boolean DEFAULT false) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$ DECLARE t public.personal_whatsapp_trials; BEGIN
IF auth.role() IS DISTINCT FROM 'service_role' THEN RAISE EXCEPTION 'forbidden'; END IF;
SELECT * INTO t FROM public.personal_whatsapp_trials WHERE user_id=_owner FOR UPDATE;
IF public.personal_wa_subscription_active(_owner) THEN UPDATE public.personal_whatsapp_trials SET status='converted' WHERE user_id=_owner AND status IN('active','deleting'); RETURN true; END IF;
IF t.user_id IS NULL OR t.status<>'active' OR (t.activated_at IS NOT NULL AND t.expires_at<=now()) OR (_instance IS NOT NULL AND t.instance_id IS DISTINCT FROM _instance) THEN RETURN false; END IF;
IF _consume THEN IF t.activated_at IS NULL OR t.messages_used>=25 THEN RETURN false; END IF; UPDATE public.personal_whatsapp_trials SET messages_used=messages_used+1 WHERE user_id=_owner; END IF; RETURN true; END $$;
CREATE OR REPLACE FUNCTION public.activate_personal_wa_trial_on_connection() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$ BEGIN
IF NEW.qr_status='connected' AND NEW.connection_type='qr_session' AND NEW.green_api_instance_id IS NOT NULL AND NEW.qr_phone IS NOT NULL THEN
UPDATE public.personal_whatsapp_trials SET activated_at=now(),expires_at=now()+interval '72 hours',next_cleanup_at=now() WHERE user_id=NEW.workspace_owner_id AND workspace_owner_id=NEW.workspace_owner_id AND phone=NEW.qr_phone AND instance_id=NEW.green_api_instance_id AND status='active' AND activated_at IS NULL;
END IF; RETURN NEW; END $$;
REVOKE ALL ON FUNCTION public.activate_personal_wa_trial_on_connection() FROM PUBLIC,anon,authenticated; GRANT EXECUTE ON FUNCTION public.activate_personal_wa_trial_on_connection() TO service_role;
CREATE TRIGGER personal_wa_verified_activation AFTER INSERT OR UPDATE OF qr_status,qr_phone,green_api_instance_id ON public.workspace_whatsapp_settings FOR EACH ROW EXECUTE FUNCTION public.activate_personal_wa_trial_on_connection();
CREATE OR REPLACE FUNCTION public.claim_personal_wa_trial_cleanup() RETURNS SETOF public.personal_whatsapp_trials LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$ DECLARE t public.personal_whatsapp_trials; BEGIN
IF auth.role() IS DISTINCT FROM 'service_role' THEN RAISE EXCEPTION 'forbidden'; END IF;
FOR t IN SELECT tr.* FROM public.personal_whatsapp_trials tr WHERE tr.status IN('active','deleting') AND tr.activated_at IS NOT NULL AND tr.expires_at<=now() AND tr.next_cleanup_at<=now() AND (tr.cleanup_lease_until IS NULL OR tr.cleanup_lease_until<now()) AND NOT EXISTS(SELECT 1 FROM public.workspace_whatsapp_settings w WHERE w.workspace_owner_id=tr.user_id AND w.personal_provision_until>now()) ORDER BY tr.expires_at LIMIT 10 FOR UPDATE OF tr SKIP LOCKED LOOP
IF public.personal_wa_subscription_active(t.user_id) THEN UPDATE public.personal_whatsapp_trials SET status='converted',cleanup_lease_until=NULL WHERE user_id=t.user_id; CONTINUE; END IF;
UPDATE public.personal_whatsapp_trials SET status='deleting',cleanup_lease_until=now()+interval '90 seconds' WHERE user_id=t.user_id RETURNING * INTO t;
UPDATE public.workspace_whatsapp_settings SET qr_status='disconnected',last_checked_at=now() WHERE workspace_owner_id=t.user_id AND green_api_instance_id=t.instance_id; RETURN NEXT t; END LOOP; END $$;