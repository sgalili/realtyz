CREATE OR REPLACE FUNCTION public.save_personal_wa_provision(_owner uuid,_claim uuid,_instance text,_token text) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$ BEGIN
IF auth.role() IS DISTINCT FROM 'service_role' THEN RAISE EXCEPTION 'forbidden'; END IF;
IF _instance !~ '^[0-9]{1,12}$' OR length(_token)<1 OR NOT public.personal_wa_access(_owner,NULL,false) THEN RETURN false; END IF;
IF EXISTS(SELECT 1 FROM public.workspace_whatsapp_settings WHERE green_api_instance_id=_instance AND workspace_owner_id<>_owner) THEN RETURN false; END IF;
UPDATE public.workspace_whatsapp_settings SET green_api_instance_id=_instance,green_api_token=_token,qr_status='pending',qr_phone=NULL,last_checked_at=now() WHERE workspace_owner_id=_owner AND personal_provision_claim=_claim AND personal_provision_until>now();
IF NOT FOUND THEN RETURN false; END IF;
UPDATE public.personal_whatsapp_trials SET instance_id=_instance WHERE user_id=_owner AND status='active' AND (activated_at IS NULL OR expires_at>now()); RETURN true; END $$;
REVOKE ALL ON FUNCTION public.save_personal_wa_provision(uuid,uuid,text,text) FROM PUBLIC,anon,authenticated; GRANT EXECUTE ON FUNCTION public.save_personal_wa_provision(uuid,uuid,text,text) TO service_role;