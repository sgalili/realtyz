CREATE TABLE public.wa_group_monitor_rules (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_owner_id uuid NOT NULL,
  name text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 120),
  keywords text[] NOT NULL DEFAULT '{}',
  enabled boolean NOT NULL DEFAULT true,
  created_by uuid,
  last_run_at timestamptz,
  last_run_error text,
  last_found_count integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.wa_group_monitor_rules TO authenticated;
GRANT ALL ON public.wa_group_monitor_rules TO service_role;
ALTER TABLE public.wa_group_monitor_rules ENABLE ROW LEVEL SECURITY;
CREATE POLICY "workspace reads wa monitor rules" ON public.wa_group_monitor_rules FOR SELECT TO authenticated USING (public.ws_current_access(workspace_owner_id));
CREATE POLICY "workspace inserts wa monitor rules" ON public.wa_group_monitor_rules FOR INSERT TO authenticated WITH CHECK (public.ws_current_access(workspace_owner_id));
CREATE POLICY "workspace updates wa monitor rules" ON public.wa_group_monitor_rules FOR UPDATE TO authenticated USING (public.ws_current_access(workspace_owner_id)) WITH CHECK (public.ws_current_access(workspace_owner_id));
CREATE POLICY "workspace deletes wa monitor rules" ON public.wa_group_monitor_rules FOR DELETE TO authenticated USING (public.ws_current_access(workspace_owner_id));
CREATE INDEX wa_group_monitor_rules_ws ON public.wa_group_monitor_rules(workspace_owner_id);

CREATE TABLE public.wa_group_monitor_findings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_owner_id uuid NOT NULL,
  message_id text NOT NULL,
  group_id text NOT NULL,
  group_name text,
  sender_chat_id text,
  sender_name text,
  content text NOT NULL,
  message_at timestamptz,
  rule_ids uuid[] NOT NULL DEFAULT '{}',
  matched_keywords text[] NOT NULL DEFAULT '{}',
  mode text NOT NULL DEFAULT 'manual' CHECK (mode IN ('manual','autopilot','copilot')),
  autopilot_consent_at timestamptz,
  autopilot_consent_by uuid,
  draft_message text,
  draft_version integer NOT NULL DEFAULT 0,
  status text NOT NULL DEFAULT 'new' CHECK (status IN ('new','sending','replied','dismissed')),
  last_error text,
  sent_at timestamptz,
  sent_by uuid,
  sent_message_id text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (workspace_owner_id, message_id)
);
GRANT SELECT ON public.wa_group_monitor_findings TO authenticated;
GRANT ALL ON public.wa_group_monitor_findings TO service_role;
ALTER TABLE public.wa_group_monitor_findings ENABLE ROW LEVEL SECURITY;
CREATE POLICY "workspace reads wa monitor findings" ON public.wa_group_monitor_findings FOR SELECT TO authenticated USING (public.ws_current_access(workspace_owner_id));
CREATE INDEX wa_group_monitor_findings_ws ON public.wa_group_monitor_findings(workspace_owner_id, message_at DESC);