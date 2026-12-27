-- Groups the broker deleted from the system (for example, only admins may post there): hidden everywhere and never sent to.
CREATE TABLE IF NOT EXISTS public.personal_wa_blocked_groups (
  workspace_owner_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  instance_id text NOT NULL,
  chat_id text NOT NULL CHECK (chat_id ~ '^[0-9-]+@g\.us$'),
  reason text,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (workspace_owner_id, instance_id, chat_id)
);
GRANT SELECT ON public.personal_wa_blocked_groups TO authenticated;
GRANT ALL ON public.personal_wa_blocked_groups TO service_role;
ALTER TABLE public.personal_wa_blocked_groups ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS personal_wa_blocked_groups_owner_read ON public.personal_wa_blocked_groups;
CREATE POLICY personal_wa_blocked_groups_owner_read ON public.personal_wa_blocked_groups FOR SELECT TO authenticated USING (workspace_owner_id = auth.uid());
INSERT INTO public.deploy_migrations_applied(name) VALUES ('20261228150000_personal_wa_blocked_groups') ON CONFLICT DO NOTHING;