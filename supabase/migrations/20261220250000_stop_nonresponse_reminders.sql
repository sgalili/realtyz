-- Spam law: a business may be asked for consent once. The automatic 24 hour reminder to a broker who never answered
-- the first invitation is a second unsolicited message, so it stops. Reminders after a positive reply are not affected,
-- and a Super Admin can still send a reminder by hand from the users card.
DROP TRIGGER IF EXISTS broker_nonresponse_on_invitation ON public.admin_broker_onboarding;

UPDATE public.broker_outreach_recovery_jobs
   SET status='cancelled', last_error='Stopped: no consent from the broker (spam law, one consent request)', updated_at=now()
 WHERE kind='nonresponse_24h' AND status IN ('pending','processing','blocked_template');

-- Any job that slips in later is refused at send time too.
CREATE OR REPLACE FUNCTION public.broker_nonresponse_job_eligible(_key text) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$ SELECT false $$;
REVOKE ALL ON FUNCTION public.broker_nonresponse_job_eligible(text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.broker_nonresponse_job_eligible(text) TO service_role;

INSERT INTO public.audit_logs(actor_id,action,target_table,target_id,details)
VALUES(NULL,'system.broker_nonresponse_reminders_stopped','broker_outreach_recovery_jobs',NULL,jsonb_build_object('reason','spam_law_single_consent_request'));

INSERT INTO public.deploy_migrations_applied(name) VALUES ('20261220250000_stop_nonresponse_reminders') ON CONFLICT DO NOTHING;
