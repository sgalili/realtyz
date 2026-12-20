-- How well each found group fits every keyword of the search, in percent, shown as tags on its card.
ALTER TABLE public.wa_group_discoveries ADD COLUMN IF NOT EXISTS keyword_fit jsonb NOT NULL DEFAULT '{}'::jsonb;

INSERT INTO public.deploy_migrations_applied(name) VALUES ('20261220320000_wa_group_discovery_keyword_fit') ON CONFLICT DO NOTHING;
