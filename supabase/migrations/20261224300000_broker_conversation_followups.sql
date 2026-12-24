-- Rita never lets an invited broker's conversation die: while the 24 hour window he opened is still open,
-- when Rita spoke last and 3 hours passed in silence, she writes the next step herself (at most 2 times per window).
-- Sunday to Thursday 9:00 to 20:00, Friday 9:00 to 13:00 (Israel). Never after a removal, a polite no or a manual takeover.
CREATE OR REPLACE FUNCTION public.broker_conversation_followup_candidates(_limit int DEFAULT 10)
RETURNS TABLE(broker_id uuid, phone text, last_user_text text)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE il timestamp := (now() AT TIME ZONE 'Asia/Jerusalem'); d int := extract(dow FROM (now() AT TIME ZONE 'Asia/Jerusalem'));
BEGIN
  IF auth.role() IS DISTINCT FROM 'service_role' AND current_user NOT IN ('postgres','supabase_admin') THEN RAISE EXCEPTION 'forbidden' USING ERRCODE='42501'; END IF;
  IF d = 6 OR il::time < time '09:00' OR (d = 5 AND il::time >= time '13:00') OR il::time >= time '20:00' THEN RETURN; END IF;
  RETURN QUERY
  WITH s AS (
    SELECT DISTINCT ON (rs.user_id) rs.id, rs.user_id, rs.phone, rs.mode
    FROM public.rita_live_sessions rs
    JOIN public.broker_outreach_journeys j ON j.broker_id = rs.user_id
    WHERE rs.channel = 'whatsapp' AND rs.phone IS NOT NULL AND j.opted_out_at IS NULL AND j.enabled IS DISTINCT FROM false
    ORDER BY rs.user_id, rs.last_message_at DESC
  ), m AS (
    SELECT s.user_id, s.phone, s.mode,
      (SELECT max(x.created_at) FROM public.rita_live_messages x WHERE x.session_id = s.id AND x.role = 'user') AS last_user_at,
      (SELECT x.content FROM public.rita_live_messages x WHERE x.session_id = s.id AND x.role = 'user' ORDER BY x.created_at DESC LIMIT 1) AS last_user_text,
      (SELECT max(x.created_at) FROM public.rita_live_messages x WHERE x.session_id = s.id AND x.role IN ('assistant','admin')) AS last_out_at
    FROM s
  )
  SELECT m.user_id, m.phone, m.last_user_text FROM m
  WHERE m.mode IS DISTINCT FROM 'human'
    AND m.last_user_at > now() - interval '23 hours'
    AND m.last_out_at > m.last_user_at
    AND m.last_out_at < now() - interval '3 hours'
    AND NOT public.contact_send_blocked(m.phone, m.user_id, true)
    AND m.last_user_text !~* '(הסר|תסיר|לא מעוניין|לא מעוניינת|לא רלוונטי|תפסיק|אל תשלח|לא תודה|לא צריך|יש לי (כבר )?(מערכת|תוכנה))'
    AND NOT EXISTS (SELECT 1 FROM public.rita_callbacks c WHERE c.user_id = m.user_id AND c.status IN ('pending','sending'))
    AND (SELECT count(*) FROM public.broker_outreach_events e WHERE e.broker_id = m.user_id AND e.kind = 'conversation_followup_sent' AND e.created_at > m.last_user_at) < 2
  ORDER BY m.last_out_at
  LIMIT greatest(1, least(_limit, 20));
END $$;
REVOKE ALL ON FUNCTION public.broker_conversation_followup_candidates(int) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.broker_conversation_followup_candidates(int) TO service_role;

NOTIFY pgrst, 'reload schema';
INSERT INTO public.deploy_migrations_applied(name) VALUES ('20261224300000_broker_conversation_followups') ON CONFLICT DO NOTHING;
