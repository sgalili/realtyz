-- Yad2 re-check: the live state of the current check (which broker, what step, until when) and a Super Admin stop.
DROP FUNCTION IF EXISTS public.get_broker_wa_audit_sample();
CREATE FUNCTION public.get_broker_wa_audit_sample()
RETURNS TABLE(broker_id uuid, full_name text, saved_phone text, found_phone text, result text, name_ok boolean,
  job_status text, reply_text text, created_at timestamptz, checked_at timestamptz, fixed_at timestamptz, invite_reset_at timestamptz,
  job_updated_at timestamptz, reply_deadline timestamptz, send_reserved_at timestamptz, last_error text)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public AS $$
DECLARE run uuid;
BEGIN
 IF NOT public.has_role(auth.uid(),'super_admin') THEN RAISE EXCEPTION 'forbidden' USING ERRCODE='42501'; END IF;
 SELECT s.run_id INTO run FROM public.broker_wa_audit_samples s ORDER BY s.created_at DESC LIMIT 1;
 RETURN QUERY SELECT s.broker_id, p.full_name, s.saved_phone, s.found_phone, s.result, s.name_ok, j.status, left(s.reply_text,600), s.created_at, s.checked_at, s.fixed_at, s.invite_reset_at,
   j.updated_at, j.reply_deadline, j.send_reserved_at, j.last_error
  FROM public.broker_wa_audit_samples s JOIN public.broker_wa_scanner_jobs j ON j.id=s.job_id LEFT JOIN public.profiles p ON p.id=s.broker_id
  WHERE s.run_id=run ORDER BY s.checked_at DESC NULLS LAST, p.full_name;
END $$;
REVOKE ALL ON FUNCTION public.get_broker_wa_audit_sample() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_broker_wa_audit_sample() TO authenticated;

-- Stops the Yad2 re-check jobs still waiting (queued or waiting for Yad2's reply). A job in the middle of sending finishes on its own.
CREATE OR REPLACE FUNCTION public.stop_broker_wa_recheck()
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE me uuid := auth.uid(); n int;
BEGIN
 IF NOT public.has_role(me,'super_admin') THEN RAISE EXCEPTION 'forbidden' USING ERRCODE='42501'; END IF;
 UPDATE public.broker_wa_scanner_jobs j SET status='cancelled', last_error='stopped_by_super_admin', updated_at=now()
  WHERE j.verify_only AND j.status IN ('pending_source','ready','awaiting_reply')
    AND EXISTS(SELECT 1 FROM public.broker_wa_audit_samples s WHERE s.job_id=j.id);
 GET DIAGNOSTICS n = ROW_COUNT;
 INSERT INTO public.audit_logs(actor_id,action,target_table,target_id,details)
  VALUES(me,'super_admin.broker_wa_recheck_stop','broker_wa_scanner_jobs',NULL,jsonb_build_object('stopped',n));
 RETURN jsonb_build_object('ok',true,'stopped',n);
END $$;
REVOKE ALL ON FUNCTION public.stop_broker_wa_recheck() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.stop_broker_wa_recheck() TO authenticated;

INSERT INTO public.deploy_migrations_applied(name) VALUES ('20261220220000_broker_wa_recheck_live_stop') ON CONFLICT DO NOTHING;
