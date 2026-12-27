-- Separate days and hours for campaign posts to WhatsApp groups. Null means any time (24/7).
ALTER TABLE public.personal_wa_reply_permissions ADD COLUMN IF NOT EXISTS group_hours jsonb;
INSERT INTO public.deploy_migrations_applied(name) VALUES ('20261228100000_personal_wa_group_hours') ON CONFLICT DO NOTHING;
