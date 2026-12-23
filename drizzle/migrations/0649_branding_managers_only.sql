DROP POLICY IF EXISTS "Workspace members insert owner branding" ON public.white_label_settings;
DROP POLICY IF EXISTS "Workspace members update owner branding" ON public.white_label_settings;

CREATE POLICY "Workspace managers insert owner branding" ON public.white_label_settings
FOR INSERT TO authenticated
WITH CHECK (
  user_id = auth.uid()
  OR public.has_role(auth.uid(), 'super_admin'::public.app_role)
  OR (
    (public.has_role(auth.uid(), 'managing_broker'::public.app_role) OR public.is_admin_or_above(auth.uid()))
    AND EXISTS (SELECT 1 FROM public.workspace_memberships wm WHERE wm.workspace_owner_id = white_label_settings.user_id AND wm.user_id = auth.uid())
  )
);

CREATE POLICY "Workspace managers update owner branding" ON public.white_label_settings
FOR UPDATE TO authenticated
USING (
  user_id = auth.uid()
  OR public.has_role(auth.uid(), 'super_admin'::public.app_role)
  OR (
    (public.has_role(auth.uid(), 'managing_broker'::public.app_role) OR public.is_admin_or_above(auth.uid()))
    AND EXISTS (SELECT 1 FROM public.workspace_memberships wm WHERE wm.workspace_owner_id = white_label_settings.user_id AND wm.user_id = auth.uid())
  )
)
WITH CHECK (
  user_id = auth.uid()
  OR public.has_role(auth.uid(), 'super_admin'::public.app_role)
  OR (
    (public.has_role(auth.uid(), 'managing_broker'::public.app_role) OR public.is_admin_or_above(auth.uid()))
    AND EXISTS (SELECT 1 FROM public.workspace_memberships wm WHERE wm.workspace_owner_id = white_label_settings.user_id AND wm.user_id = auth.uid())
  )
);