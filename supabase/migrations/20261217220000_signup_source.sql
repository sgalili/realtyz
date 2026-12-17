-- Where each new account came from (UTM tags, ad click, referring site, landing page), saved once after signup.
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS signup_source jsonb;

CREATE OR REPLACE FUNCTION public.record_signup_source(_source jsonb)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF auth.uid() IS NULL OR jsonb_typeof(_source) <> 'object' OR length(_source::text) > 2000 THEN RETURN; END IF;
  -- Only a fresh, self registered account, and only once: later visits never rewrite where it came from.
  UPDATE public.profiles
     SET signup_source = _source
   WHERE id = auth.uid() AND signup_source IS NULL
     AND coalesce(created_by_super_admin, false) = false
     AND created_at > now() - interval '3 days';
END $$;
REVOKE ALL ON FUNCTION public.record_signup_source(jsonb) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.record_signup_source(jsonb) TO authenticated;

INSERT INTO public.deploy_migrations_applied(name) VALUES ('20261217220000_signup_source') ON CONFLICT DO NOTHING;
