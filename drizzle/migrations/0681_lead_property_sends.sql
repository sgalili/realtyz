-- Every property sent to a client: when, what it looked like then, and how the client answered.
-- The buyer matching hides a property already sent (by ad and by its details) unless something significant changed.
CREATE TABLE IF NOT EXISTS public.lead_property_sends (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_owner_id uuid NOT NULL,
  lead_id uuid NOT NULL REFERENCES public.leads(id) ON DELETE CASCADE,
  listing_id uuid NULL,
  source text NOT NULL DEFAULT 'crm',
  external_id text NULL,
  url text NULL,
  fingerprint text NULL,
  snapshot jsonb NOT NULL DEFAULT '{}'::jsonb,
  sent_at timestamptz NOT NULL DEFAULT now(),
  response text NOT NULL DEFAULT 'none' CHECK (response IN ('none','interested','rejected')),
  response_note text NULL,
  responded_at timestamptz NULL,
  created_by uuid NULL DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS lead_property_sends_lead_idx ON public.lead_property_sends(lead_id, sent_at DESC);
ALTER TABLE public.lead_property_sends ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS lead_property_sends_member_select ON public.lead_property_sends;
CREATE POLICY lead_property_sends_member_select ON public.lead_property_sends FOR SELECT TO authenticated
  USING (public.is_workspace_member(workspace_owner_id));
DROP POLICY IF EXISTS lead_property_sends_member_insert ON public.lead_property_sends;
CREATE POLICY lead_property_sends_member_insert ON public.lead_property_sends FOR INSERT TO authenticated
  WITH CHECK (public.is_workspace_member(workspace_owner_id)
    AND EXISTS (SELECT 1 FROM public.leads l WHERE l.id = lead_id AND l.workspace_owner_id = lead_property_sends.workspace_owner_id));
DROP POLICY IF EXISTS lead_property_sends_member_update ON public.lead_property_sends;
CREATE POLICY lead_property_sends_member_update ON public.lead_property_sends FOR UPDATE TO authenticated
  USING (public.is_workspace_member(workspace_owner_id)) WITH CHECK (public.is_workspace_member(workspace_owner_id));
GRANT SELECT, INSERT, UPDATE ON public.lead_property_sends TO authenticated;
GRANT ALL ON public.lead_property_sends TO service_role;

INSERT INTO public.deploy_migrations_applied(name) VALUES ('20261230150000_lead_property_sends') ON CONFLICT DO NOTHING;