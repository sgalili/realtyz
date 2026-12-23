-- Links each campaign launched for a property to that property, so the property card can count and list its campaigns.
CREATE TABLE IF NOT EXISTS public.listing_campaigns (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  listing_id uuid NOT NULL,
  workspace_owner_id uuid NOT NULL,
  channel text NOT NULL,
  batch text NOT NULL,
  name text,
  created_by uuid NOT NULL DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (listing_id, batch)
);
CREATE INDEX IF NOT EXISTS listing_campaigns_listing_idx ON public.listing_campaigns (listing_id, created_at DESC);
ALTER TABLE public.listing_campaigns ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS listing_campaigns_select ON public.listing_campaigns;
CREATE POLICY listing_campaigns_select ON public.listing_campaigns FOR SELECT TO authenticated USING (
  workspace_owner_id = auth.uid() OR created_by = auth.uid()
  OR EXISTS (SELECT 1 FROM public.workspace_memberships m WHERE m.workspace_owner_id = listing_campaigns.workspace_owner_id AND m.user_id = auth.uid())
);
DROP POLICY IF EXISTS listing_campaigns_insert ON public.listing_campaigns;
CREATE POLICY listing_campaigns_insert ON public.listing_campaigns FOR INSERT TO authenticated WITH CHECK (
  created_by = auth.uid() AND (
    workspace_owner_id = auth.uid()
    OR EXISTS (SELECT 1 FROM public.workspace_memberships m WHERE m.workspace_owner_id = listing_campaigns.workspace_owner_id AND m.user_id = auth.uid())
  )
);
DROP POLICY IF EXISTS listing_campaigns_superadmin ON public.listing_campaigns;
CREATE POLICY listing_campaigns_superadmin ON public.listing_campaigns FOR ALL TO authenticated
  USING (has_role(auth.uid(), 'super_admin'::app_role) AND workspace_owner_id = current_workspace_owner())
  WITH CHECK (has_role(auth.uid(), 'super_admin'::app_role) AND workspace_owner_id = current_workspace_owner());
GRANT SELECT, INSERT ON public.listing_campaigns TO authenticated;
NOTIFY pgrst, 'reload schema';
INSERT INTO public.deploy_migrations_applied(name) VALUES ('20261223950000_listing_campaigns') ON CONFLICT DO NOTHING;
