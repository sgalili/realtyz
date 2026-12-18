-- Tasks implied by a client's message (personal or official WhatsApp): prepared for the broker's approval, never created alone.
CREATE TABLE IF NOT EXISTS public.task_suggestions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_owner_id uuid NOT NULL,
  lead_id uuid NULL REFERENCES public.leads(id) ON DELETE CASCADE,
  source text NOT NULL DEFAULT 'whatsapp_personal',
  source_key text NOT NULL,
  action_type text NOT NULL DEFAULT 'follow_up',
  title text NOT NULL,
  due_at timestamptz NULL,
  evidence text NULL,
  status text NOT NULL DEFAULT 'suggested' CHECK (status IN ('suggested','approved','dismissed')),
  scheduled_item_id uuid NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  decided_at timestamptz NULL,
  UNIQUE (workspace_owner_id, source_key, title)
);
ALTER TABLE public.task_suggestions ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Workspace reads own task suggestions" ON public.task_suggestions;
CREATE POLICY "Workspace reads own task suggestions" ON public.task_suggestions FOR SELECT TO authenticated
  USING (public.is_workspace_member(workspace_owner_id, auth.uid()) OR public.has_role(auth.uid(), 'super_admin'::app_role));
DROP POLICY IF EXISTS "Workspace decides own task suggestions" ON public.task_suggestions;
CREATE POLICY "Workspace decides own task suggestions" ON public.task_suggestions FOR UPDATE TO authenticated
  USING (public.is_workspace_member(workspace_owner_id, auth.uid()) OR public.has_role(auth.uid(), 'super_admin'::app_role))
  WITH CHECK (public.is_workspace_member(workspace_owner_id, auth.uid()) OR public.has_role(auth.uid(), 'super_admin'::app_role));
CREATE INDEX IF NOT EXISTS task_suggestions_open ON public.task_suggestions (workspace_owner_id, created_at DESC) WHERE status = 'suggested';

INSERT INTO public.deploy_migrations_applied(name) VALUES ('20261218210000_task_suggestions') ON CONFLICT DO NOTHING;
