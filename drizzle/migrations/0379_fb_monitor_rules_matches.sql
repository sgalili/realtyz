CREATE TABLE public.fb_monitor_rules (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_owner_id uuid NOT NULL,
  name text NOT NULL DEFAULT '',
  keywords text[] NOT NULL DEFAULT '{}',
  exclude_keywords text[] NOT NULL DEFAULT '{}',
  cities text[] NOT NULL DEFAULT '{}',
  deal_type text NOT NULL DEFAULT 'sale' CHECK (deal_type IN ('sale','rent','any')),
  budget_min numeric,
  budget_max numeric,
  allow_public_reply boolean NOT NULL DEFAULT false,
  auto_messenger boolean NOT NULL DEFAULT false,
  whatsapp_after_turns integer NOT NULL DEFAULT 3 CHECK (whatsapp_after_turns BETWEEN 1 AND 20),
  enabled boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.fb_monitor_rules TO authenticated;
GRANT ALL ON public.fb_monitor_rules TO service_role;
ALTER TABLE public.fb_monitor_rules ENABLE ROW LEVEL SECURITY;
CREATE INDEX fb_monitor_rules_ws_idx ON public.fb_monitor_rules (workspace_owner_id);
CREATE POLICY "ws select rules" ON public.fb_monitor_rules FOR SELECT TO authenticated USING (public.ws_current_access(workspace_owner_id));
CREATE POLICY "ws insert rules" ON public.fb_monitor_rules FOR INSERT TO authenticated WITH CHECK (public.ws_current_access(workspace_owner_id));
CREATE POLICY "ws update rules" ON public.fb_monitor_rules FOR UPDATE TO authenticated USING (public.ws_current_access(workspace_owner_id)) WITH CHECK (public.ws_current_access(workspace_owner_id));
CREATE POLICY "ws delete rules" ON public.fb_monitor_rules FOR DELETE TO authenticated USING (public.ws_current_access(workspace_owner_id));

CREATE TABLE public.fb_monitor_matches (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_owner_id uuid NOT NULL,
  rule_id uuid REFERENCES public.fb_monitor_rules(id) ON DELETE SET NULL,
  external_id text NOT NULL,
  source_kind text NOT NULL DEFAULT 'comment' CHECK (source_kind IN ('post','comment')),
  author_name text,
  author_id text,
  content text NOT NULL DEFAULT '',
  permalink text,
  matched_keywords text[] NOT NULL DEFAULT '{}',
  recommended_action text NOT NULL CHECK (recommended_action IN ('messenger','public_reply','skip')),
  reason text,
  draft_message text,
  status text NOT NULL DEFAULT 'new' CHECK (status IN ('new','sent','dismissed','failed')),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (workspace_owner_id, external_id)
);
GRANT SELECT, UPDATE, DELETE ON public.fb_monitor_matches TO authenticated;
GRANT ALL ON public.fb_monitor_matches TO service_role;
ALTER TABLE public.fb_monitor_matches ENABLE ROW LEVEL SECURITY;
CREATE INDEX fb_monitor_matches_ws_idx ON public.fb_monitor_matches (workspace_owner_id, created_at DESC);
CREATE POLICY "ws select matches" ON public.fb_monitor_matches FOR SELECT TO authenticated USING (public.ws_current_access(workspace_owner_id));
CREATE POLICY "ws update matches" ON public.fb_monitor_matches FOR UPDATE TO authenticated USING (public.ws_current_access(workspace_owner_id)) WITH CHECK (public.ws_current_access(workspace_owner_id));
CREATE POLICY "ws delete matches" ON public.fb_monitor_matches FOR DELETE TO authenticated USING (public.ws_current_access(workspace_owner_id));