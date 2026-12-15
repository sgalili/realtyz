-- Global content the super admin edits (tutorial overrides, welcome slides per platform mode, video requests).
CREATE TABLE IF NOT EXISTS public.site_content (
  key text PRIMARY KEY,
  value jsonb NOT NULL DEFAULT '{}'::jsonb,
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid
);
ALTER TABLE public.site_content ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "site_content readable by all" ON public.site_content;
CREATE POLICY "site_content readable by all" ON public.site_content FOR SELECT TO anon, authenticated USING (true);
DROP POLICY IF EXISTS "site_content super admin insert" ON public.site_content;
CREATE POLICY "site_content super admin insert" ON public.site_content FOR INSERT TO authenticated WITH CHECK (public.has_role(auth.uid(), 'super_admin'::app_role));
DROP POLICY IF EXISTS "site_content super admin update" ON public.site_content;
CREATE POLICY "site_content super admin update" ON public.site_content FOR UPDATE TO authenticated USING (public.has_role(auth.uid(), 'super_admin'::app_role)) WITH CHECK (public.has_role(auth.uid(), 'super_admin'::app_role));
DROP POLICY IF EXISTS "site_content super admin delete" ON public.site_content;
CREATE POLICY "site_content super admin delete" ON public.site_content FOR DELETE TO authenticated USING (public.has_role(auth.uid(), 'super_admin'::app_role));
GRANT SELECT ON public.site_content TO anon, authenticated;
GRANT INSERT, UPDATE, DELETE ON public.site_content TO authenticated;
