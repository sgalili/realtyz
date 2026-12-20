-- Super Admin users page: what the account itself did in the system (actions only, no client details).
-- Returns kind, time and a count per kind per hour: never a name, phone, address or message text.
-- An account we opened (broker import) has done nothing of its own before its first login.

CREATE OR REPLACE FUNCTION public.super_admin_user_actions(_user_id uuid, _days integer DEFAULT 365)
RETURNS TABLE (at timestamptz, kind text, n integer)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
#variable_conflict use_column
DECLARE first_login timestamptz; opened_by_us boolean; since timestamptz;
BEGIN
  IF auth.uid() IS NULL OR NOT public.has_role(auth.uid(), 'super_admin'::app_role) THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
  END IF;
  SELECT o.first_login_at, true INTO first_login, opened_by_us FROM public.admin_broker_onboarding o WHERE o.user_id = _user_id;
  opened_by_us := coalesce(opened_by_us, false);
  since := now() - make_interval(days => greatest(1, least(coalesce(_days, 365), 1095)));

  RETURN QUERY
  WITH raw AS (
    SELECT p.created_at AS at, 'signup'::text AS kind FROM public.profiles p WHERE p.id = _user_id AND NOT opened_by_us
    UNION ALL SELECT first_login, 'first_login' WHERE opened_by_us AND first_login IS NOT NULL
    UNION ALL
    SELECT l.created_at, CASE WHEN coalesce(l.source, 'manual') ILIKE '%yad2%' THEN 'listing_yad2'
                              WHEN coalesce(l.source, 'manual') = 'manual' THEN 'listing_manual' ELSE 'listing_import' END
      FROM public.listings l WHERE coalesce(l.workspace_owner_id, l.user_id) = _user_id AND l.created_at >= since
    UNION ALL
    SELECT d.created_at, CASE WHEN coalesce(d.created_by_bulk, false) THEN 'lead_import' ELSE 'lead' END
      FROM public.leads d WHERE d.workspace_owner_id = _user_id AND coalesce(d.is_demo, false) = false AND d.created_at >= since
    UNION ALL
    SELECT s.created_at, CASE WHEN s.item_type IN ('task', 'follow_up') THEN 'task' WHEN s.item_type = 'social_post' THEN 'scheduled_post' ELSE 'broadcast' END
      FROM public.scheduled_items s
     WHERE coalesce(s.workspace_owner_id, s.user_id) = _user_id AND s.created_at >= since
       AND s.item_type IN ('task', 'follow_up', 'social_post', 'whatsapp_blast', 'sms_campaign', 'push')
    UNION ALL
    -- A campaign writes a row per recipient or post: one action per campaign.
    SELECT min(c.created_at), 'campaign' FROM public.campaign_logs c
     WHERE coalesce(c.workspace_owner_id, c.user_id) = _user_id AND c.created_at >= since
     GROUP BY coalesce(c.series_id::text, nullif(c.campaign_name, ''), c.id::text)
    UNION ALL
    SELECT coalesce(k.sent_at, k.created_at), 'signature_sent' FROM public.closing_documents k
     WHERE coalesce(k.workspace_owner_id, k.user_id) = _user_id AND coalesce(k.sent_at, k.created_at) >= since
    UNION ALL
    SELECT k.signed_at, 'signature_signed' FROM public.closing_documents k
     WHERE coalesce(k.workspace_owner_id, k.user_id) = _user_id AND k.signed_at >= since
    UNION ALL
    SELECT w.created_at, 'whatsapp_connected' FROM public.personal_whatsapp_accounts w
     WHERE coalesce(w.workspace_owner_id, w.user_id) = _user_id AND w.created_at >= since
    UNION ALL
    SELECT m.created_at, 'meeting' FROM public.meetings m WHERE coalesce(m.workspace_owner_id, m.user_id) = _user_id AND m.created_at >= since
    UNION ALL
    SELECT t.created_at, 'tour' FROM public.property_tours t WHERE t.owner_id = _user_id AND t.created_at >= since
    UNION ALL
    SELECT a.created_at, CASE WHEN a.action_type = 'note' THEN 'note' ELSE 'call' END
      FROM public.interaction_activity_log a
     WHERE a.actor_id = _user_id AND a.action_type IN ('note', 'call', 'log_call') AND a.created_at >= since
    UNION ALL
    SELECT r.created_at, 'rita' FROM public.rita_live_messages r JOIN public.rita_live_sessions s ON s.id = r.session_id
     WHERE s.user_id = _user_id AND r.role = 'user' AND r.created_at >= since
    UNION ALL
    SELECT h.created_at, 'rita' FROM public.ai_drawer_history h WHERE h.user_id = _user_id AND h.role = 'user' AND h.created_at >= since
    UNION ALL
    SELECT x.created_at, 'credit_purchase' FROM public.credit_transactions x
     WHERE x.user_id = _user_id AND x.type IN ('topup', 'purchase') AND x.created_at >= since
  ), msg AS (
    -- Messages the account sent to clients: by hand in the official channel, and through the system on the personal line
    -- (not the replies Rita sent on autopilot). The same send can land in both logs, so an hour takes the larger count.
    SELECT date_trunc('hour', g.created_at) AS hr, max(g.created_at) AS at, count(*)::int AS n, 1 AS src
      FROM public.messages g JOIN public.leads l ON l.id = g.lead_id
     WHERE l.workspace_owner_id = _user_id AND g.direction = 'outbound' AND g.sender_type IN ('agent', 'broker', 'human') AND g.created_at >= since
     GROUP BY 1
    UNION ALL
    SELECT date_trunc('hour', q.created_at), max(q.created_at), count(DISTINCT q.external_id)::int, 2
      FROM public.personal_whatsapp_message_log q
     WHERE q.workspace_owner_id = _user_id AND q.direction = 'out' AND q.event_type = 'outgoingAPIMessageReceived'
       AND q.chat_id LIKE '%@c.us' AND q.created_at >= since
       AND NOT EXISTS (SELECT 1 FROM public.personal_wa_campaign_replies c
                        WHERE c.workspace_owner_id = _user_id AND c.provider_id = q.external_id AND (c.identity = 'rita' OR c.mode = 'autopilot'))
     GROUP BY 1
  ), own AS (
    SELECT r.at, r.kind FROM raw r
     WHERE r.at IS NOT NULL AND (r.kind IN ('signup', 'first_login') OR NOT opened_by_us OR (first_login IS NOT NULL AND r.at >= first_login))
  ), grouped AS (
    SELECT max(o.at) AS at, o.kind, count(*)::int AS n FROM own o GROUP BY o.kind, date_trunc('hour', o.at)
    UNION ALL
    SELECT max(m.at), 'message', max(m.n) FROM msg m
     WHERE NOT opened_by_us OR (first_login IS NOT NULL AND m.at >= first_login)
     GROUP BY m.hr
  )
  SELECT g.at, g.kind, g.n FROM grouped g ORDER BY g.at DESC LIMIT 1000;

  -- Logins: the open sessions and the last sign in. Read apart, so a missing grant on auth.sessions never hides the rest.
  BEGIN
    RETURN QUERY
    SELECT max(z.at), 'login'::text, 1 FROM (
      SELECT x.created_at AS at FROM auth.sessions x WHERE x.user_id = _user_id AND x.created_at >= since
      UNION ALL SELECT u.last_sign_in_at FROM auth.users u WHERE u.id = _user_id AND u.last_sign_in_at >= since
    ) z WHERE z.at IS NOT NULL GROUP BY date_trunc('day', z.at);
  EXCEPTION WHEN insufficient_privilege OR undefined_table THEN
    RETURN QUERY SELECT u.last_sign_in_at, 'login'::text, 1 FROM auth.users u WHERE u.id = _user_id AND u.last_sign_in_at >= since;
  END;
END $$;
REVOKE ALL ON FUNCTION public.super_admin_user_actions(uuid, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.super_admin_user_actions(uuid, integer) TO authenticated;

INSERT INTO public.deploy_migrations_applied(name) VALUES ('20261220120000_super_admin_user_actions') ON CONFLICT DO NOTHING;
