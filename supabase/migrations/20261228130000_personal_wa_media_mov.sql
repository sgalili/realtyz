-- iPhone videos (.mov) can be attached to personal WhatsApp campaigns.
UPDATE storage.buckets SET allowed_mime_types = array_append(allowed_mime_types, 'video/quicktime')
WHERE id = 'personal-wa-media' AND NOT ('video/quicktime' = ANY(coalesce(allowed_mime_types, '{}')));
INSERT INTO public.deploy_migrations_applied(name) VALUES ('20261228130000_personal_wa_media_mov') ON CONFLICT DO NOTHING;
