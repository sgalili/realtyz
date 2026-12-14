-- Free AI search in group monitoring: the search terms Rita derived from each long query.
ALTER TABLE public.wa_group_monitor_rules ADD COLUMN IF NOT EXISTS ai_terms jsonb NOT NULL DEFAULT '{}'::jsonb;
