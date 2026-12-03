ALTER TABLE public.fb_monitor_rules
  ADD COLUMN group_scope text NOT NULL DEFAULT 'connected' CHECK (group_scope IN ('connected','append','replace')),
  ADD COLUMN extra_group_ids text[] NOT NULL DEFAULT '{}';
CREATE INDEX fb_monitor_matches_rule_idx ON public.fb_monitor_matches (rule_id);