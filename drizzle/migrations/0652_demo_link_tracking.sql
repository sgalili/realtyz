-- Personal short demo links (toraff.co.il/d/<code>): did the person Rita sent it to open the demo,
-- which pages did he see and for how long. One code per person, reused for every link sent to him.
CREATE TABLE IF NOT EXISTS public.demo_links (
  code text PRIMARY KEY CHECK (code ~ '^[A-Za-z0-9]{6,16}$'),
  user_id uuid NOT NULL UNIQUE REFERENCES public.profiles(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS public.demo_link_events (
  id bigserial PRIMARY KEY,
  code text NOT NULL REFERENCES public.demo_links(code) ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('open','page','leave')),
  path text,
  duration_ms int NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS demo_link_events_code ON public.demo_link_events(code, created_at DESC);
ALTER TABLE public.demo_links ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.demo_link_events ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS demo_links_super_admin_read ON public.demo_links;
CREATE POLICY demo_links_super_admin_read ON public.demo_links FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.user_roles r WHERE r.user_id = auth.uid() AND r.role = 'super_admin'));
DROP POLICY IF EXISTS demo_link_events_super_admin_read ON public.demo_link_events;
CREATE POLICY demo_link_events_super_admin_read ON public.demo_link_events FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.user_roles r WHERE r.user_id = auth.uid() AND r.role = 'super_admin'));

-- The person's code, created once (server side only).
CREATE OR REPLACE FUNCTION public.demo_link_code(_user uuid)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE c text; alphabet text := 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789';
BEGIN
  IF auth.role() IS DISTINCT FROM 'service_role' AND current_user NOT IN ('postgres','supabase_admin') THEN RAISE EXCEPTION 'forbidden' USING ERRCODE='42501'; END IF;
  SELECT code INTO c FROM public.demo_links WHERE user_id = _user;
  IF c IS NOT NULL THEN RETURN c; END IF;
  LOOP
    SELECT string_agg(substr(alphabet, 1 + floor(random() * length(alphabet))::int, 1), '') INTO c FROM generate_series(1, 7);
    BEGIN
      INSERT INTO public.demo_links(code, user_id) VALUES (c, _user);
      RETURN c;
    EXCEPTION WHEN unique_violation THEN
      SELECT code INTO c FROM public.demo_links WHERE user_id = _user;
      IF c IS NOT NULL THEN RETURN c; END IF;
    END;
  END LOOP;
END $$;
REVOKE ALL ON FUNCTION public.demo_link_code(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.demo_link_code(uuid) TO service_role;

-- Called by the visitor's browser (no sign in). Unknown codes and floods are ignored silently.
CREATE OR REPLACE FUNCTION public.track_demo_link(_code text, _kind text, _path text DEFAULT NULL, _duration_ms int DEFAULT 0)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF _code IS NULL OR _code !~ '^[A-Za-z0-9]{6,16}$' OR _kind NOT IN ('open','page','leave') THEN RETURN; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.demo_links WHERE code = _code) THEN RETURN; END IF;
  IF (SELECT count(*) FROM public.demo_link_events WHERE code = _code AND created_at > now() - interval '1 day') >= 500 THEN RETURN; END IF;
  INSERT INTO public.demo_link_events(code, kind, path, duration_ms)
  VALUES (_code, _kind, left(_path, 200), greatest(0, least(coalesce(_duration_ms, 0), 21600000)));
END $$;
REVOKE ALL ON FUNCTION public.track_demo_link(text,text,text,int) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.track_demo_link(text,text,text,int) TO anon, authenticated, service_role;

NOTIFY pgrst, 'reload schema';
INSERT INTO public.deploy_migrations_applied(name) VALUES ('20261224200000_demo_link_tracking') ON CONFLICT DO NOTHING;
