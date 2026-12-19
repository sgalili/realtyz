-- Pre-check before the WhatsApp invitation stack: the latest Yad2 re-check of each chosen broker since a given time.
CREATE OR REPLACE FUNCTION public.get_broker_invite_precheck(_ids uuid[], _since timestamptz)
RETURNS TABLE(broker_id uuid, full_name text, saved_phone text, found_phone text, result text, name_ok boolean, job_status text)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public AS $$
BEGIN
 IF NOT public.has_role(auth.uid(),'super_admin') THEN RAISE EXCEPTION 'forbidden' USING ERRCODE='42501'; END IF;
 RETURN QUERY SELECT DISTINCT ON (s.broker_id) s.broker_id, p.full_name, s.saved_phone, s.found_phone, s.result, s.name_ok, j.status
  FROM public.broker_wa_audit_samples s JOIN public.broker_wa_scanner_jobs j ON j.id=s.job_id LEFT JOIN public.profiles p ON p.id=s.broker_id
  WHERE s.broker_id = ANY(_ids) AND s.created_at >= _since
  ORDER BY s.broker_id, s.created_at DESC;
END $$;
REVOKE ALL ON FUNCTION public.get_broker_invite_precheck(uuid[], timestamptz) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_broker_invite_precheck(uuid[], timestamptz) TO authenticated;

INSERT INTO public.deploy_migrations_applied(name) VALUES ('20261219140000_broker_invite_precheck') ON CONFLICT DO NOTHING;
