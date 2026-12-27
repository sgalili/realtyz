-- Saved lists of WhatsApp groups (for example "השרון", "משקיעים"), to send group campaigns per list.
CREATE TABLE IF NOT EXISTS public.personal_wa_group_lists (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_owner_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  instance_id text NOT NULL,
  name text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 60),
  group_ids text[] NOT NULL DEFAULT '{}',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS personal_wa_group_lists_owner ON public.personal_wa_group_lists(workspace_owner_id, instance_id);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.personal_wa_group_lists TO authenticated;
GRANT ALL ON public.personal_wa_group_lists TO service_role;
ALTER TABLE public.personal_wa_group_lists ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS personal_wa_group_lists_owner ON public.personal_wa_group_lists;
CREATE POLICY personal_wa_group_lists_owner ON public.personal_wa_group_lists FOR ALL TO authenticated
  USING (workspace_owner_id = auth.uid()) WITH CHECK (workspace_owner_id = auth.uid());
INSERT INTO public.deploy_migrations_applied(name) VALUES ('20261228120000_personal_wa_group_lists') ON CONFLICT DO NOTHING;