-- The published site reports the fingerprint of the code it runs, so the Super Admin's preview can show that a publish is waiting.
CREATE TABLE IF NOT EXISTS public.app_source_reports (
  host text PRIMARY KEY,
  source text NOT NULL,
  reported_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.app_source_reports ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "super admin reads app source" ON public.app_source_reports;
CREATE POLICY "super admin reads app source" ON public.app_source_reports FOR SELECT TO authenticated USING (public.has_role(auth.uid(), 'super_admin'));

-- Any signed in visitor of the published domain may report it; nothing else can be written.
CREATE OR REPLACE FUNCTION public.report_app_source(_host text, _source text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE h text := lower(regexp_replace(coalesce(_host, ''), '^www\.', ''));
BEGIN
  IF auth.uid() IS NULL OR h <> 'toraff.co.il' OR _source !~ '^[0-9a-f]{16}$' THEN RETURN; END IF;
  INSERT INTO public.app_source_reports(host, source, reported_at) VALUES (h, _source, now())
  ON CONFLICT (host) DO UPDATE SET source = EXCLUDED.source, reported_at = now()
  WHERE app_source_reports.source IS DISTINCT FROM EXCLUDED.source OR app_source_reports.reported_at < now() - interval '10 minutes';
END $$;
REVOKE ALL ON FUNCTION public.report_app_source(text, text) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.report_app_source(text, text) TO authenticated;

INSERT INTO public.deploy_migrations_applied(name) VALUES ('20261218230000_app_source_reports') ON CONFLICT DO NOTHING;
