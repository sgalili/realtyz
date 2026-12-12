CREATE TABLE public.personal_wa_recipient_snapshots (
  workspace_owner_id uuid NOT NULL,
  user_id uuid NOT NULL DEFAULT auth.uid(),
  instance_id text NOT NULL,
  kind text NOT NULL,
  rows jsonb NOT NULL DEFAULT '[]'::jsonb,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, workspace_owner_id, instance_id, kind)
);
ALTER TABLE public.personal_wa_recipient_snapshots ENABLE ROW LEVEL SECURITY;
CREATE POLICY "own snapshots select" ON public.personal_wa_recipient_snapshots FOR SELECT TO authenticated USING (user_id = (select auth.uid()));
CREATE POLICY "own snapshots insert" ON public.personal_wa_recipient_snapshots FOR INSERT TO authenticated WITH CHECK (user_id = (select auth.uid()) AND workspace_owner_id = (select auth.uid()) AND kind IN ('contacts','groups'));
CREATE POLICY "own snapshots update" ON public.personal_wa_recipient_snapshots FOR UPDATE TO authenticated USING (user_id = (select auth.uid())) WITH CHECK (user_id = (select auth.uid()) AND workspace_owner_id = (select auth.uid()));
CREATE POLICY "own snapshots delete" ON public.personal_wa_recipient_snapshots FOR DELETE TO authenticated USING (user_id = (select auth.uid()));
GRANT SELECT, INSERT, UPDATE, DELETE ON public.personal_wa_recipient_snapshots TO authenticated;