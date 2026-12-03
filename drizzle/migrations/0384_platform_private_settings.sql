CREATE TABLE public.platform_private_settings (
  id boolean PRIMARY KEY DEFAULT true CHECK (id),
  green_partner_token text,
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid
);
GRANT SELECT, INSERT, UPDATE ON public.platform_private_settings TO authenticated;
GRANT ALL ON public.platform_private_settings TO service_role;
ALTER TABLE public.platform_private_settings ENABLE ROW LEVEL SECURITY;
CREATE POLICY "super admin reads private settings" ON public.platform_private_settings FOR SELECT TO authenticated USING ((select public.has_role((select auth.uid()), 'super_admin')));
CREATE POLICY "super admin inserts private settings" ON public.platform_private_settings FOR INSERT TO authenticated WITH CHECK ((select public.has_role((select auth.uid()), 'super_admin')));
CREATE POLICY "super admin updates private settings" ON public.platform_private_settings FOR UPDATE TO authenticated USING ((select public.has_role((select auth.uid()), 'super_admin'))) WITH CHECK ((select public.has_role((select auth.uid()), 'super_admin')));
INSERT INTO public.platform_private_settings (id) VALUES (true);