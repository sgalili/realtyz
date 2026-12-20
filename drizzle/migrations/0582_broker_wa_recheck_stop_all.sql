-- The red stop button cancels the Yad2 re-check in every open stage, including while the page is read or the inquiry is being sent.
-- The scanner only moves a job on while it is still in the stage it claimed, so a cancelled job never continues.
CREATE OR REPLACE FUNCTION public.stop_broker_wa_recheck()
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE me uuid := auth.uid(); n int;
BEGIN
 IF NOT public.has_role(me,'super_admin') THEN RAISE EXCEPTION 'forbidden' USING ERRCODE='42501'; END IF;
 UPDATE public.broker_wa_scanner_jobs j SET status='cancelled', last_error='stopped_by_super_admin', updated_at=now()
  WHERE j.verify_only AND j.status IN ('pending_source','reading_source','ready','sending','awaiting_reply')
    AND EXISTS(SELECT 1 FROM public.broker_wa_audit_samples s WHERE s.job_id=j.id);
 GET DIAGNOSTICS n = ROW_COUNT;
 INSERT INTO public.audit_logs(actor_id,action,target_table,target_id,details)
  VALUES(me,'super_admin.broker_wa_recheck_stop','broker_wa_scanner_jobs',NULL,jsonb_build_object('stopped',n));
 RETURN jsonb_build_object('ok',true,'stopped',n);
END $$;
REVOKE ALL ON FUNCTION public.stop_broker_wa_recheck() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.stop_broker_wa_recheck() TO authenticated;

INSERT INTO public.deploy_migrations_applied(name) VALUES ('20261220240000_broker_wa_recheck_stop_all') ON CONFLICT DO NOTHING;
