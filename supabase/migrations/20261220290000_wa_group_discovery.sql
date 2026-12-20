-- Finding public WhatsApp groups by keywords: suggestions only. Joining is a tap by the user in their own WhatsApp.
CREATE TABLE IF NOT EXISTS public.wa_group_discoveries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_owner_id uuid NOT NULL,
  found_by uuid NOT NULL,
  invite_code text NOT NULL CHECK (invite_code ~ '^[A-Za-z0-9]{16,32}$'),
  title text,
  reason text,
  score int NOT NULL DEFAULT 0 CHECK (score BETWEEN 0 AND 100),
  keywords text[] NOT NULL DEFAULT '{}',
  source_url text,
  source_title text,
  status text NOT NULL DEFAULT 'suggested' CHECK (status IN ('suggested','opened','joined','dismissed')),
  opened_at timestamptz,
  joined_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (workspace_owner_id, invite_code)
);
CREATE INDEX IF NOT EXISTS wa_group_discoveries_ws_idx ON public.wa_group_discoveries (workspace_owner_id, status, score DESC);
ALTER TABLE public.wa_group_discoveries ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Workspace reads its group suggestions" ON public.wa_group_discoveries;
CREATE POLICY "Workspace reads its group suggestions" ON public.wa_group_discoveries FOR SELECT TO authenticated
  USING (public.can_access_workspace_owner(workspace_owner_id));
GRANT SELECT ON public.wa_group_discoveries TO authenticated;
GRANT ALL ON public.wa_group_discoveries TO service_role;

-- Each search and each opened invitation is counted, for the daily caps.
CREATE TABLE IF NOT EXISTS public.wa_group_discovery_log (
  id bigserial PRIMARY KEY,
  workspace_owner_id uuid NOT NULL,
  user_id uuid NOT NULL,
  kind text NOT NULL CHECK (kind IN ('search','open')),
  detail jsonb NOT NULL DEFAULT '{}',
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS wa_group_discovery_log_idx ON public.wa_group_discovery_log (workspace_owner_id, kind, created_at DESC);
ALTER TABLE public.wa_group_discovery_log ENABLE ROW LEVEL SECURITY;
GRANT ALL ON public.wa_group_discovery_log TO service_role;
GRANT USAGE, SELECT ON SEQUENCE public.wa_group_discovery_log_id_seq TO service_role;

INSERT INTO public.deploy_migrations_applied(name) VALUES ('20261220290000_wa_group_discovery') ON CONFLICT DO NOTHING;
