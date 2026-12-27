-- Personal WhatsApp campaign attachments up to 100MB.
UPDATE storage.buckets SET file_size_limit = 104857600 WHERE id = 'personal-wa-media';
INSERT INTO public.deploy_migrations_applied(name) VALUES ('20261228110000_personal_wa_media_100mb') ON CONFLICT DO NOTHING;
