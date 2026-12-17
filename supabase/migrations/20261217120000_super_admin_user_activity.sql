-- Super Admin users page: per-account client counts and a full activity feed.
-- Read only, Super Admin only (checked inside), SECURITY DEFINER so it can read across workspaces.

CREATE OR REPLACE FUNCTION public.super_admin_user_client_counts()
RETURNS TABLE (user_id uuid, listings_count bigint, buyers_count bigint)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
#variable_conflict use_column
BEGIN
  IF NOT public.has_role(auth.uid(), 'super_admin'::app_role) THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
  END IF;
  RETURN QUERY
  WITH l AS (
    SELECT coalesce(workspace_owner_id, user_id) AS uid, count(*) AS n
    FROM public.listings GROUP BY 1
  ), b AS (
    SELECT workspace_owner_id AS uid, count(*) AS n
    FROM public.leads WHERE lead_category = 'buyer' AND coalesce(is_demo, false) = false GROUP BY 1
  )
  SELECT p.id, coalesce(l.n, 0), coalesce(b.n, 0)
  FROM public.profiles p LEFT JOIN l ON l.uid = p.id LEFT JOIN b ON b.uid = p.id;
END $$;

CREATE OR REPLACE FUNCTION public.super_admin_user_activity(_user_id uuid, _limit integer DEFAULT 300)
RETURNS TABLE (at timestamptz, kind text, title text, detail text)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
#variable_conflict use_column
BEGIN
  IF NOT public.has_role(auth.uid(), 'super_admin'::app_role) THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
  END IF;
  RETURN QUERY
  SELECT * FROM (
    SELECT p.created_at, 'signup'::text, 'נרשם למערכת'::text, coalesce(p.full_name, p.email, p.phone, '')::text
      FROM public.profiles p WHERE p.id = _user_id
    UNION ALL
    SELECT m.created_at, CASE WHEN m.role = 'user' THEN 'rita_user' ELSE 'rita_reply' END,
           CASE WHEN m.role = 'user' THEN 'כתב לריטה' ELSE 'ריטה ענתה' END, left(coalesce(m.content, ''), 600)
      FROM public.rita_live_messages m JOIN public.rita_live_sessions s ON s.id = m.session_id
      WHERE s.user_id = _user_id
    UNION ALL
    SELECT h.created_at, CASE WHEN h.role = 'user' THEN 'rita_user' ELSE 'rita_reply' END,
           CASE WHEN h.role = 'user' THEN 'שאל את ריטה' ELSE 'ריטה ענתה' END, left(coalesce(h.content, ''), 600)
      FROM public.ai_drawer_history h WHERE h.user_id = _user_id
    UNION ALL
    SELECT l.created_at, 'listing', 'נכס נוסף', concat_ws(', ', l.property_title, l.address, l.city)
      FROM public.listings l WHERE coalesce(l.workspace_owner_id, l.user_id) = _user_id
    UNION ALL
    SELECT d.created_at, 'lead', 'לקוח נוסף', concat_ws(' · ', d.full_name, d.lead_category)
      FROM public.leads d WHERE d.workspace_owner_id = _user_id AND coalesce(d.is_demo, false) = false
    UNION ALL
    SELECT c.created_at, 'campaign', 'קמפיין', concat_ws(' · ', c.campaign_name, c.channel, c.status)
      FROM public.campaign_logs c WHERE c.user_id = _user_id
    UNION ALL
    SELECT t.created_at, 'credit', 'תנועת ארנק', concat_ws(' · ', t.type, t.amount_ils::text || ' ₪', t.note)
      FROM public.credit_transactions t WHERE t.user_id = _user_id
    UNION ALL
    SELECT a.created_at, 'action', coalesce(a.action_type, 'פעולה'), left(coalesce(a.content, ''), 400)
      FROM public.interaction_activity_log a WHERE a.actor_id = _user_id OR a.user_id = _user_id
  ) feed
  ORDER BY 1 DESC
  LIMIT greatest(1, least(coalesce(_limit, 300), 1000));
END $$;

REVOKE ALL ON FUNCTION public.super_admin_user_client_counts() FROM public, anon;
REVOKE ALL ON FUNCTION public.super_admin_user_activity(uuid, integer) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.super_admin_user_client_counts() TO authenticated;
GRANT EXECUTE ON FUNCTION public.super_admin_user_activity(uuid, integer) TO authenticated;
