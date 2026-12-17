-- The Super Admin replay page reads a user's full Rita conversation (both channels), oldest first, untruncated.
CREATE OR REPLACE FUNCTION public.super_admin_rita_transcript(_user_id uuid, _limit integer DEFAULT 400)
RETURNS TABLE (at timestamptz, role text, content text, channel text)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
#variable_conflict use_column
BEGIN
  IF NOT public.has_role(auth.uid(), 'super_admin'::app_role) THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
  END IF;
  RETURN QUERY
  SELECT * FROM (
    SELECT m.created_at, CASE WHEN m.role = 'user' THEN 'user' ELSE 'assistant' END, coalesce(m.content, ''), coalesce(s.channel, 'chat')
      FROM public.rita_live_messages m JOIN public.rita_live_sessions s ON s.id = m.session_id
      WHERE s.user_id = _user_id
    UNION ALL
    SELECT h.created_at, CASE WHEN h.role = 'user' THEN 'user' ELSE 'assistant' END, coalesce(h.content, ''), 'drawer'
      FROM public.ai_drawer_history h WHERE h.user_id = _user_id
  ) t
  ORDER BY 1 ASC
  LIMIT greatest(1, least(coalesce(_limit, 400), 2000));
END $$;
REVOKE ALL ON FUNCTION public.super_admin_rita_transcript(uuid, integer) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.super_admin_rita_transcript(uuid, integer) TO authenticated;

INSERT INTO public.deploy_migrations_applied(name) VALUES ('20261218020000_super_admin_rita_transcript') ON CONFLICT DO NOTHING;
