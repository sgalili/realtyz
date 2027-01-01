-- The day after the first login: one WhatsApp message about his own listing (real views if any, otherwise one tap to share it), inside the 24 hour reply window.
ALTER TABLE public.broker_outreach_recovery_jobs DROP CONSTRAINT IF EXISTS broker_outreach_recovery_jobs_kind_check;
ALTER TABLE public.broker_outreach_recovery_jobs ADD CONSTRAINT broker_outreach_recovery_jobs_kind_check CHECK (kind = ANY (ARRAY['post_call'::text, 'nonresponse_24h'::text, 'login_sequence'::text, 'login_reminder'::text, 'day2_value'::text]));
INSERT INTO public.deploy_migrations_applied(name) VALUES ('20270101110000_broker_day2_value') ON CONFLICT DO NOTHING;
