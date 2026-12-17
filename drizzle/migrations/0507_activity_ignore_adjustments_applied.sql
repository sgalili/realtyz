-- Wallet corrections by the system or an admin (manual_adjustment) are not something the user did:
-- the old free credits removal made dormant and stuck users look active.
DROP FUNCTION IF EXISTS public.super_admin_users_last_activity();
CREATE FUNCTION public.super_admin_users_last_activity()
RETURNS TABLE (user_id uuid, last_at timestamptz, last_kind text, activity_count bigint, last_sign_in_at timestamptz)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
#variable_conflict use_column
BEGIN
  IF NOT public.has_role(auth.uid(), 'super_admin'::app_role) THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
  END IF;
  RETURN QUERY
  WITH phones AS (
    SELECT x.id AS uid, CASE WHEN x.d LIKE '0%' THEN '972' || substr(x.d, 2) ELSE x.d END AS ph
      FROM (SELECT p.id, regexp_replace(coalesce(p.phone, ''), '\D', '', 'g') AS d FROM public.profiles p) x
     WHERE length(x.d) >= 9
  ), feed AS (
    SELECT s.user_id AS uid, m.created_at AS at, 'rita'::text AS kind
      FROM public.rita_live_messages m JOIN public.rita_live_sessions s ON s.id = m.session_id
      WHERE s.user_id IS NOT NULL AND m.role = 'user'
    UNION ALL SELECT h.user_id, h.created_at, 'rita' FROM public.ai_drawer_history h WHERE h.role = 'user'
    UNION ALL SELECT ph.uid, m.created_at, 'whatsapp' FROM public.messages m
      JOIN phones ph ON regexp_replace(coalesce(m.metadata->>'sender_phone', m.metadata->>'wa_from', ''), '\D', '', 'g') = ph.ph
      WHERE m.direction = 'inbound' AND m.platform = 'whatsapp'
    UNION ALL SELECT coalesce(l.workspace_owner_id, l.user_id), l.created_at, 'listing' FROM public.listings l
    UNION ALL SELECT d.workspace_owner_id, d.created_at, 'lead' FROM public.leads d WHERE coalesce(d.is_demo, false) = false
    UNION ALL SELECT c.user_id, c.created_at, 'campaign' FROM public.campaign_logs c
    -- Only spending counts: gifts and daily bonuses are not something the user did.
    UNION ALL SELECT t.user_id, t.created_at, 'credit' FROM public.credit_transactions t WHERE t.amount_ils < 0 AND t.type <> 'manual_adjustment'
    UNION ALL SELECT u.id, u.last_sign_in_at, 'login' FROM auth.users u WHERE u.last_sign_in_at IS NOT NULL
  ), ranked AS (
    SELECT uid, at, kind, count(*) FILTER (WHERE kind <> 'login') OVER (PARTITION BY uid) AS n,
           row_number() OVER (PARTITION BY uid ORDER BY at DESC) AS r
    FROM feed WHERE uid IS NOT NULL AND at IS NOT NULL
  )
  SELECT r.uid, r.at, r.kind, r.n, u.last_sign_in_at
    FROM ranked r LEFT JOIN auth.users u ON u.id = r.uid
   WHERE r.r = 1;
END $$;
REVOKE ALL ON FUNCTION public.super_admin_users_last_activity() FROM public, anon;
GRANT EXECUTE ON FUNCTION public.super_admin_users_last_activity() TO authenticated;

INSERT INTO public.deploy_migrations_applied(name) VALUES ('20261218110000_activity_ignore_adjustments') ON CONFLICT DO NOTHING;
