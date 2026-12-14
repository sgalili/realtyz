-- Edits a super admin makes inside the public demo workspace (/demo/...).
-- The demo data itself is fictional and built in the browser; this table only holds
-- the super admin's changes on top of it. Everyone may read them (they are shown to
-- every demo visitor); only a super admin may write.
CREATE TABLE IF NOT EXISTS public.demo_workspace_rows (
  demo_role text NOT NULL,
  table_name text NOT NULL,
  row_id text NOT NULL,
  data jsonb NOT NULL DEFAULT '{}'::jsonb,
  deleted boolean NOT NULL DEFAULT false,
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid DEFAULT auth.uid(),
  PRIMARY KEY (demo_role, table_name, row_id)
);

ALTER TABLE public.demo_workspace_rows ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS demo_rows_read ON public.demo_workspace_rows;
CREATE POLICY demo_rows_read ON public.demo_workspace_rows
  FOR SELECT TO anon, authenticated USING (true);

DROP POLICY IF EXISTS demo_rows_super_admin_write ON public.demo_workspace_rows;
CREATE POLICY demo_rows_super_admin_write ON public.demo_workspace_rows
  FOR ALL TO authenticated
  USING (public.has_role(auth.uid(), 'super_admin'::app_role))
  WITH CHECK (public.has_role(auth.uid(), 'super_admin'::app_role));

GRANT SELECT ON public.demo_workspace_rows TO anon, authenticated;
GRANT INSERT, UPDATE, DELETE ON public.demo_workspace_rows TO authenticated;

CREATE INDEX IF NOT EXISTS demo_workspace_rows_role_idx ON public.demo_workspace_rows (demo_role, updated_at);
