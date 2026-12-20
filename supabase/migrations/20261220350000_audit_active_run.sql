-- The Yad2 check panel shows the run that is still running: a later automatic one broker check (an undelivered invite)
-- no longer hides a manual run of 100 that is still going. Order: the latest manual run with jobs still in work,
-- else the latest manual run, else the latest run.
CREATE OR REPLACE FUNCTION public.get_broker_wa_audit_sample()
RETURNS TABLE(broker_id uuid, full_name text, saved_phone text, found_phone text, result text, name_ok boolean,
  job_status text, reply_text text, created_at timestamptz, checked_at timestamptz, fixed_at timestamptz, invite_reset_at timestamptz,
  job_updated_at timestamptz, reply_deadline timestamptz, send_reserved_at timestamptz, last_error text,
  auto boolean, auto_outcome text, auto_resend_status text)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public AS $$
DECLARE run uuid;
BEGIN
 IF NOT public.has_role(auth.uid(),'super_admin') THEN RAISE EXCEPTION 'forbidden' USING ERRCODE='42501'; END IF;
 SELECT s.run_id INTO run FROM public.broker_wa_audit_samples s JOIN public.broker_wa_scanner_jobs j ON j.id=s.job_id
  WHERE NOT coalesce(s.auto,false) AND j.status IN ('pending_source','reading_source','ready','sending','awaiting_reply')
  ORDER BY s.created_at DESC LIMIT 1;
 IF run IS NULL THEN SELECT s.run_id INTO run FROM public.broker_wa_audit_samples s WHERE NOT coalesce(s.auto,false) ORDER BY s.created_at DESC LIMIT 1; END IF;
 IF run IS NULL THEN SELECT s.run_id INTO run FROM public.broker_wa_audit_samples s ORDER BY s.created_at DESC LIMIT 1; END IF;
 RETURN QUERY SELECT s.broker_id, p.full_name, s.saved_phone, s.found_phone, s.result, s.name_ok, j.status, left(s.reply_text,600), s.created_at, s.checked_at, s.fixed_at, s.invite_reset_at,
   j.updated_at, j.reply_deadline, j.send_reserved_at, j.last_error, s.auto, s.auto_outcome, s.auto_resend_status
  FROM public.broker_wa_audit_samples s JOIN public.broker_wa_scanner_jobs j ON j.id=s.job_id LEFT JOIN public.profiles p ON p.id=s.broker_id
  WHERE s.run_id=run ORDER BY s.checked_at DESC NULLS LAST, p.full_name;
END $$;
REVOKE ALL ON FUNCTION public.get_broker_wa_audit_sample() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_broker_wa_audit_sample() TO authenticated;

INSERT INTO public.deploy_migrations_applied(name) VALUES ('20261220350000_audit_active_run') ON CONFLICT DO NOTHING;
