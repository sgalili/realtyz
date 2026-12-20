-- Group details for found WhatsApp groups: name from the invitation page, photo, description and member count when known,
-- plus the free text search that found them.
ALTER TABLE public.wa_group_discoveries ADD COLUMN IF NOT EXISTS description text;
ALTER TABLE public.wa_group_discoveries ADD COLUMN IF NOT EXISTS member_count integer;
ALTER TABLE public.wa_group_discoveries ADD COLUMN IF NOT EXISTS photo_url text;
ALTER TABLE public.wa_group_discoveries ADD COLUMN IF NOT EXISTS search_query text;

INSERT INTO public.deploy_migrations_applied(name) VALUES ('20261220300000_wa_group_discovery_details') ON CONFLICT DO NOTHING;
