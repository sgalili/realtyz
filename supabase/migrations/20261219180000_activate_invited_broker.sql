-- A broker invited by a Super Admin already has a name, office, area and license on file, and proved the phone with the
-- invitation code. At first sign in the account becomes a broker at once, without the details step.
CREATE OR REPLACE FUNCTION public.activate_invited_broker()
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE uid uuid := auth.uid(); ob record; office text; area text; lic text;
BEGIN
 IF uid IS NULL THEN RETURN jsonb_build_object('ok', false, 'error', 'auth_required'); END IF;
 SELECT * INTO ob FROM public.admin_broker_onboarding WHERE user_id = uid;
 IF NOT FOUND THEN RETURN jsonb_build_object('ok', false, 'error', 'not_invited'); END IF;
 IF EXISTS (SELECT 1 FROM public.broker_role_suspensions WHERE user_id = uid) THEN RETURN jsonb_build_object('ok', false, 'error', 'suspended'); END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(uid::text, 0));
 PERFORM public.ensure_profile_row(uid);
 IF EXISTS (SELECT 1 FROM public.profiles WHERE id = uid AND primary_user_type IS NOT NULL AND primary_user_type <> 'broker') THEN
  RETURN jsonb_build_object('ok', false, 'error', 'other_type');
 END IF;
 SELECT NULLIF(btrim(agency_name), '') INTO office FROM public.white_label_settings WHERE user_id = uid;
 SELECT NULLIF(btrim(city), ''), NULLIF(btrim(broker_license_number), '') INTO area, lic FROM public.profiles WHERE id = uid;
 lic := coalesce(lic, ob.imported_license_number);

 INSERT INTO public.user_roles(user_id, role) VALUES (uid, 'agent') ON CONFLICT (user_id, role) DO NOTHING;
 UPDATE public.profiles SET primary_user_type = 'broker',
   signup_details = coalesce(signup_details, '{}'::jsonb) || jsonb_build_object('office_name', coalesce(office, full_name, ''), 'service_area', coalesce(area, 'כל הארץ'))
  WHERE id = uid;
 UPDATE public.workspace_memberships SET account_type = 'real_estate' WHERE user_id = uid AND workspace_owner_id = uid;
 -- A license not yet verified keeps the usual temporary access, exactly as a regular signup.
 IF ob.license_verified_at IS NULL AND NOT EXISTS (SELECT 1 FROM public.broker_license_grace WHERE user_id = uid) THEN
  INSERT INTO public.broker_license_grace(user_id, license_number, expires_at) VALUES (uid, coalesce(lic, ''), now() + interval '14 days');
 END IF;
 INSERT INTO public.audit_logs(actor_id, action, target_table, target_id, details)
 VALUES (uid, 'invited_broker_activated', 'admin_broker_onboarding', uid::text, jsonb_build_object('source', ob.import_source));
 RETURN jsonb_build_object('ok', true);
END $$;
REVOKE ALL ON FUNCTION public.activate_invited_broker() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.activate_invited_broker() TO authenticated;

INSERT INTO public.deploy_migrations_applied(name) VALUES ('20261219180000_activate_invited_broker') ON CONFLICT DO NOTHING;
