DROP FUNCTION IF EXISTS public.super_admin_users_last_activity();

-- User cards show real activity only: what was done FOR an account before its first login (imports, leads opened by us,
-- system bonuses) is not the user's own action, and any invitation channel counts as "invited".

CREATE OR REPLACE FUNCTION public.admin_broker_onboarding_statuses() RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public AS $$
DECLARE result jsonb;
BEGIN
 IF auth.uid() IS NULL OR NOT public.has_role(auth.uid(),'super_admin') THEN RAISE EXCEPTION 'forbidden' USING ERRCODE='42501'; END IF;
 WITH counts AS (SELECT l.workspace_owner_id,count(*) FILTER(WHERE NOT(coalesce(l.is_published,false) OR coalesce(l.affiliate_enabled,false))) AS pending,count(*) FILTER(WHERE coalesce(l.is_published,false) OR coalesce(l.affiliate_enabled,false)) AS published FROM public.listings l JOIN public.admin_broker_onboarding o ON o.user_id=l.workspace_owner_id WHERE coalesce(l.status,'') NOT IN ('removed','sold','discarded','deleted','closed','archived','off_market','נמכר','הוסר') AND l.canonical_duplicate_of IS NULL GROUP BY l.workspace_owner_id),
 sends AS (SELECT s.broker_id, max(s.created_at) AS at FROM public.broker_invitation_sends s WHERE s.status NOT IN ('failed','sending','unknown') GROUP BY s.broker_id),
 invited AS (SELECT o.user_id, coalesce(o.invited_at, o.first_invitation_at, o.email_invited_at, s.at, j.run_started_at) AS at
   FROM public.admin_broker_onboarding o LEFT JOIN sends s ON s.broker_id=o.user_id LEFT JOIN public.broker_outreach_journeys j ON j.broker_id=o.user_id AND j.outreach_message_id IS NOT NULL)
 SELECT coalesce(jsonb_object_agg(o.user_id,jsonb_build_object('stage',CASE WHEN o.first_login_at IS NULL AND i.at IS NULL THEN 'not_invited' WHEN o.first_login_at IS NULL THEN 'pending_otp' WHEN coalesce(c.pending,0)>0 THEN 'pending_property_review' WHEN coalesce(c.published,0)>0 THEN 'published' ELSE 'pending_inventory' END,'invited_at',i.at,'first_login_at',o.first_login_at,'pending_properties',coalesce(c.pending,0),'published_properties',coalesce(c.published,0))),'{}'::jsonb) INTO result
 FROM public.admin_broker_onboarding o LEFT JOIN counts c ON c.workspace_owner_id=o.user_id LEFT JOIN invited i ON i.user_id=o.user_id;
 RETURN result;
END $$;
REVOKE ALL ON FUNCTION public.admin_broker_onboarding_statuses() FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.admin_broker_onboarding_statuses() TO authenticated,service_role;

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
    -- Only money the user moved: top ups and charges, never a bonus or an adjustment we made.
    UNION ALL SELECT t.user_id, t.created_at, 'credit' FROM public.credit_transactions t WHERE t.type IN ('topup','purchase','usage','charge','affiliate_lead_charge')
  ), own AS (
    -- An account we opened (broker import) has done nothing of its own before its first login.
    SELECT f.* FROM feed f LEFT JOIN public.admin_broker_onboarding o ON o.user_id = f.uid
    WHERE f.uid IS NOT NULL AND (o.user_id IS NULL OR (o.first_login_at IS NOT NULL AND f.at >= o.first_login_at))
  ), ranked AS (
    SELECT uid, at, kind, count(*) OVER (PARTITION BY uid) AS n, row_number() OVER (PARTITION BY uid ORDER BY at DESC) AS r FROM own
  )
  SELECT uid, at, kind, n FROM ranked WHERE r = 1;
END $$;
REVOKE ALL ON FUNCTION public.super_admin_users_last_activity() FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.super_admin_users_last_activity() TO authenticated;

CREATE OR REPLACE FUNCTION public.super_admin_user_activity(_user_id uuid, _limit integer DEFAULT 300)
RETURNS TABLE (at timestamptz, kind text, title text, detail text)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
#variable_conflict use_column
DECLARE first_login timestamptz; opened_by_us boolean;
BEGIN
  IF NOT public.has_role(auth.uid(), 'super_admin'::app_role) THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
  END IF;
  SELECT o.first_login_at, true INTO first_login, opened_by_us FROM public.admin_broker_onboarding o WHERE o.user_id = _user_id;
  opened_by_us := coalesce(opened_by_us, false);
  RETURN QUERY
  SELECT * FROM (
    SELECT p.created_at, 'signup'::text,
           CASE WHEN opened_by_us THEN 'החשבון נפתח על ידינו (ייבוא מתווכים)' ELSE 'נרשם למערכת' END::text,
           coalesce(p.full_name, p.email, '')::text
      FROM public.profiles p WHERE p.id = _user_id
    UNION ALL
    SELECT first_login, 'signup', 'נכנס לראשונה', NULL::text WHERE opened_by_us AND first_login IS NOT NULL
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
    -- Who added it and how: imported by us before the first login, or by the user (Yad2 import or by hand).
    SELECT l.created_at, 'listing',
           CASE WHEN opened_by_us AND (first_login IS NULL OR l.created_at < first_login) THEN 'נכס שייבאנו עבורו'
                WHEN coalesce(l.source, 'manual') ILIKE '%yad2%' THEN 'ייבא נכס מיד2'
                WHEN coalesce(l.source, 'manual') = 'manual' THEN 'הוסיף נכס ידנית'
                ELSE 'נכס נוסף' END,
           concat_ws(', ', nullif(l.property_title, ''), l.address, l.city)
      FROM public.listings l WHERE coalesce(l.workspace_owner_id, l.user_id) = _user_id
    UNION ALL
    SELECT d.created_at, 'lead',
           CASE WHEN opened_by_us AND (first_login IS NULL OR d.created_at < first_login) THEN 'לקוח נוסף לחשבון (לא על ידו, לפני כניסה ראשונה)'
                ELSE 'הוסיף לקוח' END,
           concat_ws(' · ', d.full_name, d.lead_category)
      FROM public.leads d WHERE d.workspace_owner_id = _user_id AND coalesce(d.is_demo, false) = false
    UNION ALL
    SELECT c.created_at, 'campaign', 'קמפיין', concat_ws(' · ', c.campaign_name, c.channel, c.status)
      FROM public.campaign_logs c WHERE c.user_id = _user_id
    UNION ALL
    SELECT t.created_at, 'credit', CASE WHEN t.amount_ils >= 0 THEN 'נוספו קרדיטים' ELSE 'חיוב קרדיטים' END,
           concat_ws(' · ', t.type, t.amount_ils::text || ' ₪', t.note)
      FROM public.credit_transactions t WHERE t.user_id = _user_id
    UNION ALL
    SELECT a.created_at, 'action', coalesce(a.action_type, 'פעולה'), left(coalesce(a.content, ''), 1000)
      FROM public.interaction_activity_log a WHERE a.actor_id = _user_id OR a.user_id = _user_id
  ) feed
  WHERE feed.created_at IS NOT NULL
  ORDER BY 1 DESC
  LIMIT greatest(1, least(coalesce(_limit, 300), 1000));
END $$;

INSERT INTO public.deploy_migrations_applied(name) VALUES ('20261219010000_user_activity_truth') ON CONFLICT DO NOTHING;