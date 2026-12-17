-- Rita's welcome goes out from the Super Admin's personal WhatsApp by default; the official number uses an approved Meta template.
ALTER TABLE public.welcome_whatsapp_settings ADD COLUMN IF NOT EXISTS via text NOT NULL DEFAULT 'personal';
ALTER TABLE public.welcome_whatsapp_settings DROP CONSTRAINT IF EXISTS welcome_whatsapp_settings_via_check;
ALTER TABLE public.welcome_whatsapp_settings ADD CONSTRAINT welcome_whatsapp_settings_via_check CHECK (via IN ('personal', 'official'));
UPDATE public.welcome_whatsapp_settings SET via = 'personal';

INSERT INTO public.deploy_migrations_applied(name) VALUES ('20261218160000_welcome_whatsapp_channel') ON CONFLICT DO NOTHING;
