-- One WhatsApp reminder, an hour after the login button, for a broker who said yes and did not sign in (within the 24 hour reply window).
ALTER TABLE public.broker_outreach_recovery_jobs DROP CONSTRAINT IF EXISTS broker_outreach_recovery_jobs_kind_check;
ALTER TABLE public.broker_outreach_recovery_jobs ADD CONSTRAINT broker_outreach_recovery_jobs_kind_check CHECK (kind = ANY (ARRAY['post_call'::text, 'nonresponse_24h'::text, 'login_sequence'::text, 'login_reminder'::text]));
INSERT INTO public.deploy_migrations_applied(name) VALUES ('20270101100000_broker_login_reminder') ON CONFLICT DO NOTHING;
