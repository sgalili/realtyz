-- Super Admin users page: the last message in each user's chat with Rita (who wrote it, the text and when).
CREATE OR REPLACE FUNCTION public.super_admin_users_last_rita_message(_ids uuid[])
RETURNS TABLE(user_id uuid, role text, content text, created_at timestamptz)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
 IF NOT public.has_role(auth.uid(), 'super_admin') THEN RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501'; END IF;
 RETURN QUERY
 SELECT DISTINCT ON (x.uid) x.uid, x.role, left(x.content, 300), x.at FROM (
  SELECT s.user_id uid, m.role, m.content, m.created_at at
   FROM public.rita_live_sessions s JOIN public.rita_live_messages m ON m.session_id = s.id
   WHERE s.user_id = ANY(_ids) AND m.role IN ('user', 'assistant') AND btrim(coalesce(m.content, '')) <> ''
  UNION ALL
  SELECT d.user_id, d.role, d.content, d.created_at
   FROM public.ai_drawer_history d
   WHERE d.user_id = ANY(_ids) AND d.role IN ('user', 'assistant') AND btrim(coalesce(d.content, '')) <> ''
 ) x ORDER BY x.uid, x.at DESC;
END $$;
REVOKE ALL ON FUNCTION public.super_admin_users_last_rita_message(uuid[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.super_admin_users_last_rita_message(uuid[]) TO authenticated;

INSERT INTO public.deploy_migrations_applied(name) VALUES ('20261219235000_users_last_rita_message') ON CONFLICT DO NOTHING;
