ALTER TABLE public.admin_account_notes ADD COLUMN completed boolean NOT NULL DEFAULT false;
CREATE OR REPLACE FUNCTION public.finalize_manual_pending_office_contacts(_actor uuid,_user uuid,_request uuid,_name text,_office text,_city text,_license text,_phone text,_whatsapp text,_email text,_gender text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE key text;
BEGIN
 IF NOT public.has_role(_actor,'super_admin') THEN RAISE EXCEPTION 'forbidden' USING ERRCODE='42501'; END IF;
 IF length(btrim(_office))<2 OR length(btrim(_name))<2 OR _gender IS NULL OR _gender NOT IN ('male','female') THEN RAISE EXCEPTION 'invalid details'; END IF;
 IF coalesce(_license,'')<>'' THEN
 PERFORM pg_advisory_xact_lock(hashtextextended('manual-office-license:'||_license,0));
 IF EXISTS(SELECT 1 FROM public.profiles WHERE id<>_user AND broker_license_number=_license) OR EXISTS(SELECT 1 FROM public.admin_broker_onboarding WHERE user_id<>_user AND imported_license_number=_license) THEN RAISE EXCEPTION 'license_conflict' USING ERRCODE='23505'; END IF;
 END IF;
 IF EXISTS(SELECT 1 FROM public.admin_broker_onboarding WHERE user_id=_user) THEN RAISE EXCEPTION 'existing onboarding'; END IF;
 INSERT INTO public.profiles(id,full_name,city,broker_license_number,created_by_super_admin,phone,email,gender) VALUES(_user,_name,nullif(_city,''),nullif(_license,''),true,nullif(_phone,''),nullif(_email,''),_gender)
 ON CONFLICT(id) DO UPDATE SET full_name=excluded.full_name,city=excluded.city,broker_license_number=excluded.broker_license_number,created_by_super_admin=true,phone=excluded.phone,email=excluded.email,gender=excluded.gender;
 INSERT INTO public.admin_broker_onboarding(user_id,created_by,import_source,contact_status,imported_license_number,manual_request_id) VALUES(_user,_actor,'manual_office','pending_contact',nullif(_license,''),_request);
 INSERT INTO public.white_label_settings(user_id,agency_name) VALUES(_user,_office) ON CONFLICT(user_id) DO UPDATE SET agency_name=excluded.agency_name;
 IF coalesce(_whatsapp,'')<>'' THEN INSERT INTO public.broker_whatsapp_contacts(broker_id,whatsapp_phone) VALUES(_user,_whatsapp); END IF;
 key:=public.broker_gender_name_key(_name);
 IF key IS NOT NULL THEN INSERT INTO public.learned_broker_genders(name_key,gender,learned_by) VALUES(key,_gender,_actor) ON CONFLICT(name_key) DO UPDATE SET gender=excluded.gender,learned_by=excluded.learned_by,updated_at=now(); END IF;
 INSERT INTO public.audit_logs(actor_id,action,target_table,target_id,details) VALUES(_actor,'super_admin.manual_pending_office','admin_broker_onboarding',_user,jsonb_build_object('request',_request,'gender',_gender));
END $$;
REVOKE ALL ON FUNCTION public.finalize_manual_pending_office_contacts(uuid,uuid,uuid,text,text,text,text,text,text,text,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.finalize_manual_pending_office_contacts(uuid,uuid,uuid,text,text,text,text,text,text,text,text) TO service_role;