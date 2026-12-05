CREATE OR REPLACE FUNCTION public.claim_external_import_job(_worker text) RETURNS SETOF public.broker_import_jobs LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE job_row public.broker_import_jobs;
BEGIN
 IF auth.role() IS DISTINCT FROM 'service_role' THEN RAISE EXCEPTION 'forbidden' USING ERRCODE='42501'; END IF;
 IF length(btrim(_worker)) NOT BETWEEN 1 AND 100 THEN RAISE EXCEPTION 'invalid_worker'; END IF;
 SELECT * INTO job_row FROM public.broker_import_jobs j
 WHERE (j.status IN ('running','queued') OR public.import_job_auto_recoverable(j.status,j.checkpoint))
 AND j.checkpoint->>'execution'='external'
 AND (j.status='running' OR NOT EXISTS(SELECT 1 FROM public.broker_import_jobs active WHERE active.created_by=j.created_by AND active.status='running' AND active.id<>j.id))
 AND (j.lease_until IS NULL OR j.lease_until<now())
 AND LEAST(CASE WHEN jsonb_typeof(j.checkpoint->'waitUntil')='number' THEN (j.checkpoint->>'waitUntil')::numeric ELSE 0 END,extract(epoch FROM j.updated_at)*1000+180000)<=extract(epoch FROM clock_timestamp())*1000
 AND public.has_role(j.created_by,'super_admin') AND NOT EXISTS(SELECT 1 FROM public.demo_view_accounts d WHERE d.user_id=j.created_by)
 ORDER BY j.created_at,j.id LIMIT 1 FOR UPDATE OF j SKIP LOCKED;
 IF NOT FOUND THEN RETURN; END IF;
 RETURN QUERY UPDATE public.broker_import_jobs SET status='running',lease_token=gen_random_uuid(),lease_until=now()+interval '180 seconds',step_started_at=now(),updated_at=now(),stage=COALESCE(checkpoint->>'phase','scanning'),checkpoint=checkpoint||jsonb_build_object('workerId',_worker,'workerHeartbeatAt',now(),'autoContinue',true,'pauseReason',NULL)||CASE WHEN job_row.status='paused' OR job_row.lease_until<now() THEN jsonb_build_object('autoRecoveredAt',now()) ELSE '{}'::jsonb END WHERE id=job_row.id RETURNING *;
END $$;
REVOKE ALL ON FUNCTION public.claim_external_import_job(text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.claim_external_import_job(text) TO service_role;
