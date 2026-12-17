-- A scheduled Rita invite remembers how it goes out: the Super Admin's personal WhatsApp or Rita's official line with a chosen approved template.
ALTER TABLE public.rita_scheduled_invites ADD COLUMN IF NOT EXISTS via text NOT NULL DEFAULT 'personal';
ALTER TABLE public.rita_scheduled_invites ADD COLUMN IF NOT EXISTS template text;

INSERT INTO public.deploy_migrations_applied(name) VALUES ('20261218120000_rita_invite_channel') ON CONFLICT DO NOTHING;
