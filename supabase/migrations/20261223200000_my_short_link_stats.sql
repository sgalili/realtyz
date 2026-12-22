-- A broker sees how a link they shared is doing: clicks, first and last click, and how many signed in after it.
-- Only for links they created themselves; nothing about other people's links.
CREATE OR REPLACE FUNCTION public.my_short_link_stats(_code text)
RETURNS TABLE(clicks bigint, first_click timestamptz, last_click timestamptz, signed_in bigint)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT count(c.id), min(c.clicked_at), max(c.clicked_at), count(c.signed_in_user_id)
  FROM public.short_links s LEFT JOIN public.link_clicks c ON c.code = s.code
  WHERE s.code = _code AND s.created_by = auth.uid();
$$;
REVOKE ALL ON FUNCTION public.my_short_link_stats(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.my_short_link_stats(text) TO authenticated;

NOTIFY pgrst, 'reload schema';
INSERT INTO public.deploy_migrations_applied(name) VALUES ('20261223200000_my_short_link_stats') ON CONFLICT DO NOTHING;
