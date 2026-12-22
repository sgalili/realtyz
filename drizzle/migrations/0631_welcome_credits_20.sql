-- The welcome gift is 20 credits; with the daily bonus of 5 a new account starts its first day with 25.
UPDATE public.signup_bonus_settings SET bonus_credits = 20, updated_at = now() WHERE id = true AND bonus_credits <> 20;

NOTIFY pgrst, 'reload schema';
INSERT INTO public.deploy_migrations_applied(name) VALUES ('20261223300000_welcome_credits_20') ON CONFLICT DO NOTHING;
