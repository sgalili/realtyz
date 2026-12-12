CREATE TABLE public.personal_wa_status_audiences (
  batch uuid PRIMARY KEY,
  workspace_owner_id uuid NOT NULL,
  participants text[] NOT NULL DEFAULT '{}',
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX personal_wa_status_audiences_owner_idx ON public.personal_wa_status_audiences (workspace_owner_id);
ALTER TABLE public.personal_wa_status_audiences ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.personal_wa_status_audiences FROM anon, authenticated;
GRANT ALL ON public.personal_wa_status_audiences TO service_role;