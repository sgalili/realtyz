-- Public bucket for watermarked copies of shared images (written only by the watermark-image function).
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('watermarked', 'watermarked', true, 20971520, ARRAY['image/jpeg','image/png'])
ON CONFLICT (id) DO NOTHING;
INSERT INTO public.deploy_migrations_applied(name) VALUES ('20261228140000_watermarked_bucket') ON CONFLICT DO NOTHING;
