CREATE OR REPLACE FUNCTION public.finalize_manual_pending_office(_actor uuid,_user uuid,_request uuid,_name text,_office text,_city text,_license text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
 IF NOT public.has_role(_actor,'super_admin') THEN RAISE EXCEPTION 'forbidden'; END IF;
 IF length(btrim(_office))<2 OR length(btrim(_name))<2 THEN RAISE EXCEPTION 'invalid name'; END IF;
 IF EXISTS(SELECT 1 FROM public.profiles WHERE id=_user) THEN RAISE EXCEPTION 'existing profile'; END IF;
 INSERT INTO public.profiles(id,full_name,city,broker_license_number,created_by_super_admin) VALUES(_user,_name,nullif(_city,''),nullif(_license,''),true);
 INSERT INTO public.admin_broker_onboarding(user_id,created_by,import_source,contact_status,imported_license_number,manual_request_id) VALUES(_user,_actor,'manual_office','pending_contact',nullif(_license,''),_request);
 INSERT INTO public.white_label_settings(user_id,agency_name) VALUES(_user,_office) ON CONFLICT(user_id) DO UPDATE SET agency_name=excluded.agency_name;
 INSERT INTO public.audit_logs(actor_id,action,target_table,target_id,details) VALUES(_actor,'super_admin.manual_pending_office','admin_broker_onboarding',_user,jsonb_build_object('request',_request));
END $$;