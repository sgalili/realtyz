-- Every link a broker sends a client is short and trackable (toraff.co.il/l/<code>), never a long raw URL.
CREATE OR REPLACE FUNCTION public.create_my_short_link(_target text, _source text DEFAULT 'property_share')
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _code text; _uid uuid := auth.uid();
BEGIN
  IF _uid IS NULL THEN RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501'; END IF;
  IF _target IS NULL OR _target NOT LIKE 'https://toraff.co.il/%' OR length(_target) > 600 THEN RAISE EXCEPTION 'invalid target'; END IF;
  -- The same target by the same person reuses its code.
  SELECT code INTO _code FROM public.short_links WHERE created_by = _uid AND target = _target ORDER BY created_at DESC LIMIT 1;
  IF _code IS NOT NULL THEN RETURN _code; END IF;
  IF (SELECT count(*) FROM public.short_links WHERE created_by = _uid AND created_at > now() - interval '1 hour') >= 300 THEN RAISE EXCEPTION 'rate limited'; END IF;
  FOR i IN 1..5 LOOP
    _code := substr(replace(gen_random_uuid()::text, '-', ''), 1, 8);
    BEGIN
      INSERT INTO public.short_links(code, target, user_id, lead_id, source, created_by)
      VALUES (_code, _target, _uid, NULL, left(coalesce(nullif(trim(_source), ''), 'property_share'), 60), _uid);
      RETURN _code;
    EXCEPTION WHEN unique_violation THEN CONTINUE;
    END;
  END LOOP;
  RAISE EXCEPTION 'could not allocate a code';
END $$;
REVOKE ALL ON FUNCTION public.create_my_short_link(text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_my_short_link(text, text) TO authenticated, service_role;

NOTIFY pgrst, 'reload schema';
INSERT INTO public.deploy_migrations_applied(name) VALUES ('20261222600000_my_share_short_link') ON CONFLICT DO NOTHING;
