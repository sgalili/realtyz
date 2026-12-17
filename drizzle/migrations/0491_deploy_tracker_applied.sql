-- Lovable deploy tracker: which repository migrations already ran and which edge functions were redeployed.
-- Every new migration ends by recording its own name here, so the Super Admin page shows only what is still missing.
CREATE TABLE IF NOT EXISTS public.deploy_migrations_applied (
  name text PRIMARY KEY,
  applied_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS public.deploy_function_marks (
  name text PRIMARY KEY,
  rev text NOT NULL,
  marked_at timestamptz NOT NULL DEFAULT now(),
  marked_by uuid
);
ALTER TABLE public.deploy_migrations_applied ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.deploy_function_marks ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS deploy_migrations_applied_read ON public.deploy_migrations_applied;
CREATE POLICY deploy_migrations_applied_read ON public.deploy_migrations_applied FOR SELECT TO authenticated USING (public.has_role(auth.uid(), 'super_admin'::app_role));
DROP POLICY IF EXISTS deploy_function_marks_read ON public.deploy_function_marks;
CREATE POLICY deploy_function_marks_read ON public.deploy_function_marks FOR SELECT TO authenticated USING (public.has_role(auth.uid(), 'super_admin'::app_role));

-- Status for the page. Migrations from before the tracker existed are recognised by what they created.
CREATE OR REPLACE FUNCTION public.super_admin_deploy_status()
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _src text;
BEGIN
  IF NOT public.has_role(auth.uid(), 'super_admin'::app_role) THEN RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501'; END IF;
  SELECT string_agg(p.proname || ':' || p.prosrc, E'\n') INTO _src
    FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
   WHERE n.nspname = 'public' AND p.proname IN ('super_admin_user_client_counts', 'super_admin_users_last_activity', 'strip_imported_listing_exclusivity', 'trigger_speed_to_lead');
  _src := coalesce(_src, '');
  INSERT INTO public.deploy_migrations_applied(name)
  SELECT v.name FROM (VALUES
    ('20261217120000_super_admin_user_activity', _src LIKE '%super_admin_user_client_counts:%'),
    ('20261217150000_super_admin_users_last_activity', _src LIKE '%super_admin_users_last_activity:%'),
    ('20261217160000_imported_listings_not_exclusive', _src LIKE '%strip_imported_listing_exclusivity:%'),
    ('20261217170000_bonus_credits', EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'credit_wallets' AND column_name = 'welcome_bonus_ils')),
    ('20261217180000_users_last_activity_real', position('wa_from' in _src) > 0),
    ('20261217190000_toraff_brand_first_name', position('split_part(btrim(coalesce(NEW.full_name' in _src) > 0)
  ) AS v(name, ok) WHERE v.ok
  ON CONFLICT (name) DO NOTHING;
  RETURN jsonb_build_object(
    'migrations', coalesce((SELECT jsonb_agg(name ORDER BY name) FROM public.deploy_migrations_applied), '[]'::jsonb),
    'functions', coalesce((SELECT jsonb_object_agg(name, rev) FROM public.deploy_function_marks), '{}'::jsonb));
END $$;
REVOKE ALL ON FUNCTION public.super_admin_deploy_status() FROM public, anon;
GRANT EXECUTE ON FUNCTION public.super_admin_deploy_status() TO authenticated;

-- The Super Admin confirms that edge functions were redeployed at a given revision.
CREATE OR REPLACE FUNCTION public.super_admin_mark_functions_deployed(_names text[], _rev text)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _n integer;
BEGIN
  IF NOT public.has_role(auth.uid(), 'super_admin'::app_role) THEN RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501'; END IF;
  INSERT INTO public.deploy_function_marks(name, rev, marked_at, marked_by)
  SELECT DISTINCT x, _rev, now(), auth.uid() FROM unnest(_names) AS x WHERE x ~ '^[a-z0-9-]+$'
  ON CONFLICT (name) DO UPDATE SET rev = EXCLUDED.rev, marked_at = now(), marked_by = auth.uid();
  GET DIAGNOSTICS _n = ROW_COUNT;
  RETURN _n;
END $$;
REVOKE ALL ON FUNCTION public.super_admin_mark_functions_deployed(text[], text) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.super_admin_mark_functions_deployed(text[], text) TO authenticated;

INSERT INTO public.deploy_migrations_applied(name) VALUES ('20261217195000_deploy_tracker') ON CONFLICT DO NOTHING;
