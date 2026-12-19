-- Short, trackable links for messages we send (toraff.co.il/l/<code>): every click is recorded, and the click is tied
-- to the account that signs in after it, so we know how each person arrived and what they did from the click onward.
CREATE TABLE IF NOT EXISTS public.short_links (
  code text PRIMARY KEY CHECK (code ~ '^[0-9a-z]{6,16}$'),
  target text NOT NULL CHECK (target LIKE 'https://toraff.co.il/%' AND length(target) <= 600),
  user_id uuid,
  lead_id uuid,
  source text NOT NULL CHECK (length(source) BETWEEN 1 AND 60),
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS short_links_user_idx ON public.short_links (user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS public.link_clicks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  -- Null for clicks on the older personal invitation links (/i/<token>), which carry user_id and source directly.
  code text REFERENCES public.short_links(code) ON DELETE CASCADE,
  user_id uuid,
  source text,
  clicked_at timestamptz NOT NULL DEFAULT now(),
  user_agent text,
  signed_in_user_id uuid,
  signed_in_at timestamptz
);
CREATE INDEX IF NOT EXISTS link_clicks_code_idx ON public.link_clicks (code, clicked_at DESC);
CREATE INDEX IF NOT EXISTS link_clicks_user_idx ON public.link_clicks (user_id, clicked_at DESC);
CREATE INDEX IF NOT EXISTS link_clicks_signed_in_idx ON public.link_clicks (signed_in_user_id, clicked_at DESC);

ALTER TABLE public.short_links ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.link_clicks ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS short_links_super_admin_read ON public.short_links;
CREATE POLICY short_links_super_admin_read ON public.short_links FOR SELECT TO authenticated USING (public.has_role(auth.uid(), 'super_admin'::app_role));
DROP POLICY IF EXISTS link_clicks_super_admin_read ON public.link_clicks;
CREATE POLICY link_clicks_super_admin_read ON public.link_clicks FOR SELECT TO authenticated USING (public.has_role(auth.uid(), 'super_admin'::app_role));
REVOKE ALL ON public.short_links, public.link_clicks FROM anon, authenticated;
GRANT SELECT ON public.short_links, public.link_clicks TO authenticated;

-- A new short link: Super Admin from the app, or edge functions with the service role.
CREATE OR REPLACE FUNCTION public.create_short_link(_target text, _source text, _user_id uuid DEFAULT NULL, _lead_id uuid DEFAULT NULL)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _code text;
BEGIN
  IF NOT (coalesce(auth.role(), '') = 'service_role' OR public.has_role(auth.uid(), 'super_admin'::app_role)) THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
  END IF;
  IF _target IS NULL OR _target NOT LIKE 'https://toraff.co.il/%' OR length(_target) > 600 THEN RAISE EXCEPTION 'invalid target'; END IF;
  FOR i IN 1..5 LOOP
    _code := substr(replace(gen_random_uuid()::text, '-', ''), 1, 8);
    BEGIN
      INSERT INTO public.short_links(code, target, user_id, lead_id, source, created_by)
      VALUES (_code, _target, _user_id, _lead_id, left(coalesce(nullif(trim(_source), ''), 'other'), 60), auth.uid());
      RETURN _code;
    EXCEPTION WHEN unique_violation THEN CONTINUE;
    END;
  END LOOP;
  RAISE EXCEPTION 'could not allocate a code';
END $$;
REVOKE ALL ON FUNCTION public.create_short_link(text, text, uuid, uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.create_short_link(text, text, uuid, uuid) TO authenticated, service_role;

-- The public redirect: only records the click and returns where to go (and the click id, for the sign in that follows).
CREATE OR REPLACE FUNCTION public.record_link_click(_code text, _ua text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _link public.short_links; _id uuid;
BEGIN
  IF _code IS NULL OR _code !~ '^[0-9a-z]{6,16}$' THEN RETURN NULL; END IF;
  SELECT * INTO _link FROM public.short_links WHERE code = _code;
  IF NOT FOUND THEN RETURN NULL; END IF;
  INSERT INTO public.link_clicks(code, user_id, source, user_agent)
  VALUES (_link.code, _link.user_id, _link.source, left(_ua, 300)) RETURNING id INTO _id;
  RETURN jsonb_build_object('target', _link.target, 'click_id', _id);
END $$;
REVOKE ALL ON FUNCTION public.record_link_click(text, text) FROM public;
GRANT EXECUTE ON FUNCTION public.record_link_click(text, text) TO anon, authenticated, service_role;

-- After a click, the account that signs in on that device claims it once; its first touch is saved when it has none yet.
CREATE OR REPLACE FUNCTION public.claim_link_click(_click uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _row public.link_clicks;
BEGIN
  IF auth.uid() IS NULL OR _click IS NULL THEN RETURN; END IF;
  UPDATE public.link_clicks SET signed_in_user_id = auth.uid(), signed_in_at = now()
   WHERE id = _click AND signed_in_user_id IS NULL AND clicked_at > now() - interval '30 days'
   RETURNING * INTO _row;
  IF NOT FOUND THEN RETURN; END IF;
  UPDATE public.profiles
     SET signup_source = jsonb_build_object('utm_source', 'whatsapp', 'utm_medium', coalesce(_row.source, 'link'), 'link', coalesce(_row.code, 'invitation'), 'at', now())
   WHERE id = auth.uid() AND signup_source IS NULL;
END $$;
REVOKE ALL ON FUNCTION public.claim_link_click(uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.claim_link_click(uuid) TO authenticated;

INSERT INTO public.deploy_migrations_applied(name) VALUES ('20261219210000_tracked_short_links') ON CONFLICT DO NOTHING;
