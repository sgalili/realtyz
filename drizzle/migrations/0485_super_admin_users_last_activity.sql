-- Super Admin recent signups: each account's latest activity, so the list shows where a new user stands.
CREATE OR REPLACE FUNCTION public.super_admin_users_last_activity()
RETURNS TABLE (user_id uuid, last_at timestamptz, last_kind text, activity_count bigint)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
#variable_conflict use_column
BEGIN
  IF NOT public.has_role(auth.uid(), 'super_admin'::app_role) THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
  END IF;
  RETURN QUERY
  WITH feed AS (
    SELECT s.user_id AS uid, m.created_at AS at, 'rita'::text AS kind
      FROM public.rita_live_messages m JOIN public.rita_live_sessions s ON s.id = m.session_id
      WHERE s.user_id IS NOT NULL AND m.role = 'user'
    UNION ALL SELECT h.user_id, h.created_at, 'rita' FROM public.ai_drawer_history h WHERE h.role = 'user'
    UNION ALL SELECT coalesce(l.workspace_owner_id, l.user_id), l.created_at, 'listing' FROM public.listings l
    UNION ALL SELECT d.workspace_owner_id, d.created_at, 'lead' FROM public.leads d WHERE coalesce(d.is_demo, false) = false
    UNION ALL SELECT c.user_id, c.created_at, 'campaign' FROM public.campaign_logs c
    UNION ALL SELECT t.user_id, t.created_at, 'credit' FROM public.credit_transactions t
  ), ranked AS (
    SELECT uid, at, kind, count(*) OVER (PARTITION BY uid) AS n, row_number() OVER (PARTITION BY uid ORDER BY at DESC) AS r
    FROM feed WHERE uid IS NOT NULL
  )
  SELECT uid, at, kind, n FROM ranked WHERE r = 1;
END $$;

REVOKE ALL ON FUNCTION public.super_admin_users_last_activity() FROM public, anon;
GRANT EXECUTE ON FUNCTION public.super_admin_users_last_activity() TO authenticated;

-- Activity feed: full Rita message text (was cut at 600 characters).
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
    SELECT p.created_at, 'signup'::text, 'נרשם למערכת'::text, coalesce(p.full_name, p.email, '')::text
      FROM public.profiles p WHERE p.id = _user_id
    UNION ALL
    SELECT m.created_at, CASE WHEN m.role = 'user' THEN 'rita_user' ELSE 'rita_reply' END,
           CASE WHEN m.role = 'user' THEN 'כתב לריטה' ELSE 'ריטה ענתה' END, left(coalesce(m.content, ''), 4000)
      FROM public.rita_live_messages m JOIN public.rita_live_sessions s ON s.id = m.session_id
      WHERE s.user_id = _user_id
    UNION ALL
    SELECT h.created_at, CASE WHEN h.role = 'user' THEN 'rita_user' ELSE 'rita_reply' END,
           CASE WHEN h.role = 'user' THEN 'שאל את ריטה' ELSE 'ריטה ענתה' END, left(coalesce(h.content, ''), 4000)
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
    SELECT a.created_at, 'action', coalesce(a.action_type, 'פעולה'), left(coalesce(a.content, ''), 1000)
      FROM public.interaction_activity_log a WHERE a.actor_id = _user_id OR a.user_id = _user_id
  ) feed
  ORDER BY 1 DESC
  LIMIT greatest(1, least(coalesce(_limit, 300), 1000));
END $$;
