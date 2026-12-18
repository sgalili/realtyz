-- The automatic welcome to new users goes out from TORAFF's official WhatsApp by default.
ALTER TABLE public.welcome_whatsapp_settings ALTER COLUMN via SET DEFAULT 'official';
UPDATE public.welcome_whatsapp_settings SET via = 'official', updated_at = now() WHERE via = 'personal';
INSERT INTO public.deploy_migrations_applied(name) VALUES ('20261219040000_welcome_official_default') ON CONFLICT DO NOTHING;
