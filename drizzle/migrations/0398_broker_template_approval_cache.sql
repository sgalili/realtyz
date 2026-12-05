CREATE TABLE public.broker_template_approval_cache (
 waba_id text NOT NULL,
 template_name text NOT NULL,
 language text NOT NULL,
 body_text text NOT NULL,
 status text NOT NULL,
 checked_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY (waba_id, template_name, language)
);
GRANT ALL ON public.broker_template_approval_cache TO service_role;
REVOKE ALL ON public.broker_template_approval_cache FROM anon, authenticated;
ALTER TABLE public.broker_template_approval_cache ENABLE ROW LEVEL SECURITY;
CREATE POLICY service_template_approval_cache ON public.broker_template_approval_cache FOR ALL TO service_role USING (true) WITH CHECK (true);