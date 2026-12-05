ALTER TABLE public.workspace_whatsapp_settings ADD COLUMN personal_provision_claim uuid, ADD COLUMN personal_provision_until timestamptz;
ALTER TABLE public.personal_whatsapp_trials ADD COLUMN provider_deleted_at timestamptz;
CREATE OR REPLACE FUNCTION public.personal_wa_access(_owner uuid,_instance text DEFAULT NULL,_consume boolean DEFAULT false) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE t public.personal_whatsapp_trials;
BEGIN
 IF auth.role() IS DISTINCT FROM 'service_role' THEN RAISE EXCEPTION 'forbidden'; END IF;
 SELECT * INTO t FROM public.personal_whatsapp_trials WHERE user_id=_owner FOR UPDATE;
 IF public.personal_wa_subscription_active(_owner) THEN
  UPDATE public.personal_whatsapp_trials SET status='converted' WHERE user_id=_owner AND status IN('active','deleting'); RETURN true;
 END IF;
 IF t.user_id IS NULL OR t.status<>'active' OR t.expires_at<=now() OR (_instance IS NOT NULL AND t.instance_id IS DISTINCT FROM _instance) THEN RETURN false; END IF;
 IF _consume THEN
  IF t.messages_used>=25 THEN RETURN false; END IF;
  UPDATE public.personal_whatsapp_trials SET messages_used=messages_used+1 WHERE user_id=_owner;
 END IF;
 RETURN true;
END $$;
CREATE FUNCTION public.claim_personal_wa_provision(_owner uuid) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE claim uuid:=gen_random_uuid();
BEGIN
 IF auth.role() IS DISTINCT FROM 'service_role' THEN RAISE EXCEPTION 'forbidden'; END IF;
 PERFORM pg_advisory_xact_lock(hashtext('personal_wa_trial:'||_owner));
 IF EXISTS(SELECT 1 FROM public.personal_whatsapp_trials WHERE user_id=_owner AND status='deleting' AND cleanup_lease_until>now()) THEN RETURN NULL; END IF;
 IF NOT public.personal_wa_access(_owner,NULL,false) THEN RETURN NULL; END IF;
 INSERT INTO public.workspace_whatsapp_settings(workspace_owner_id) VALUES(_owner) ON CONFLICT(workspace_owner_id) DO NOTHING;
 UPDATE public.workspace_whatsapp_settings SET personal_provision_claim=claim,personal_provision_until=now()+interval '90 seconds' WHERE workspace_owner_id=_owner AND (personal_provision_until IS NULL OR personal_provision_until<now());
 IF NOT FOUND THEN RETURN NULL; END IF;
 RETURN claim;
END $$;
CREATE FUNCTION public.save_personal_wa_provision(_owner uuid,_claim uuid,_instance text,_token text) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
 IF auth.role() IS DISTINCT FROM 'service_role' THEN RAISE EXCEPTION 'forbidden'; END IF;
 IF _instance !~ '^[0-9]{1,12}$' OR length(_token)<1 OR NOT public.personal_wa_access(_owner,NULL,false) THEN RETURN false; END IF;
 IF EXISTS(SELECT 1 FROM public.workspace_whatsapp_settings WHERE green_api_instance_id=_instance AND workspace_owner_id<>_owner) THEN RETURN false; END IF;
 UPDATE public.workspace_whatsapp_settings SET green_api_instance_id=_instance,green_api_token=_token,qr_status='pending',qr_phone=NULL,last_checked_at=now() WHERE workspace_owner_id=_owner AND personal_provision_claim=_claim AND personal_provision_until>now();
 IF NOT FOUND THEN RETURN false; END IF;
 UPDATE public.personal_whatsapp_trials SET instance_id=_instance WHERE user_id=_owner AND status='active' AND expires_at>now();
 RETURN true;
END $$;
CREATE FUNCTION public.release_personal_wa_provision(_owner uuid,_claim uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
 IF auth.role() IS DISTINCT FROM 'service_role' THEN RAISE EXCEPTION 'forbidden'; END IF;
 UPDATE public.workspace_whatsapp_settings SET personal_provision_claim=NULL,personal_provision_until=NULL WHERE workspace_owner_id=_owner AND personal_provision_claim=_claim;
END $$;
CREATE OR REPLACE FUNCTION public.claim_personal_wa_trial_cleanup() RETURNS SETOF public.personal_whatsapp_trials LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE t public.personal_whatsapp_trials;
BEGIN
 IF auth.role() IS DISTINCT FROM 'service_role' THEN RAISE EXCEPTION 'forbidden'; END IF;
 FOR t IN SELECT tr.* FROM public.personal_whatsapp_trials tr WHERE tr.status IN('active','deleting') AND tr.expires_at<=now() AND tr.next_cleanup_at<=now() AND (tr.cleanup_lease_until IS NULL OR tr.cleanup_lease_until<now()) AND NOT EXISTS(SELECT 1 FROM public.workspace_whatsapp_settings w WHERE w.workspace_owner_id=tr.user_id AND w.personal_provision_until>now()) ORDER BY tr.expires_at LIMIT 10 FOR UPDATE OF tr SKIP LOCKED LOOP
  IF public.personal_wa_subscription_active(t.user_id) THEN UPDATE public.personal_whatsapp_trials SET status='converted',cleanup_lease_until=NULL WHERE user_id=t.user_id; CONTINUE; END IF;
  UPDATE public.personal_whatsapp_trials SET status='deleting',cleanup_lease_until=now()+interval '90 seconds' WHERE user_id=t.user_id RETURNING * INTO t;
  UPDATE public.workspace_whatsapp_settings SET qr_status='disconnected',last_checked_at=now() WHERE workspace_owner_id=t.user_id AND green_api_instance_id=t.instance_id;
  RETURN NEXT t;
 END LOOP;
END $$;
REVOKE ALL ON FUNCTION public.claim_personal_wa_provision(uuid), public.save_personal_wa_provision(uuid,uuid,text,text), public.release_personal_wa_provision(uuid,uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.claim_personal_wa_provision(uuid), public.save_personal_wa_provision(uuid,uuid,text,text), public.release_personal_wa_provision(uuid,uuid) TO service_role;