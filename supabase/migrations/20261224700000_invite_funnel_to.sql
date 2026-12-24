-- Invitation funnel: an end date too, for "yesterday" and a chosen date range.
DROP FUNCTION IF EXISTS public.super_admin_invite_funnel(timestamptz);
CREATE OR REPLACE FUNCTION public.super_admin_invite_funnel(_from timestamptz DEFAULT NULL, _to timestamptz DEFAULT NULL)
RETURNS TABLE(sent bigint, delivered bigint, read bigint, failed bigint, replied bigint, positive bigint, negative bigint, called bigint, opted_out bigint, auto_reply bigint, link_requested bigint, logged_in bigint)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $$
BEGIN
 IF NOT public.has_role(auth.uid(),'super_admin') THEN RAISE EXCEPTION 'forbidden' USING ERRCODE='42501'; END IF;
 RETURN QUERY
 WITH latest AS (
  SELECT DISTINCT ON (s.broker_id) s.broker_id, s.delivery_status ds, s.created_at
  FROM public.broker_invitation_sends s
  WHERE s.message_id IS NOT NULL AND (_from IS NULL OR s.created_at >= _from) AND (_to IS NULL OR s.created_at < _to)
  ORDER BY s.broker_id, s.created_at DESC),
 ev AS (
  SELECT e.broker_id,
   bool_or(e.kind IN ('initial_reply_accepted','positive_reply','opt_out','decline_farewell_sent','login_link_requested')) replied,
   bool_or(e.kind IN ('positive_reply','initial_reply_accepted')) pos,
   bool_or(e.kind='decline_farewell_sent' OR (e.kind='opt_out' AND e.detail->>'reason'='declined_reply')) neg,
   bool_or(e.kind='opt_out' AND coalesce(e.detail->>'reason','removal_request')='removal_request') opt,
   bool_or(e.kind='auto_reply_detected') auto,
   bool_or(e.kind='login_link_requested') link, bool_or(e.kind='first_otp_login') login
  FROM public.broker_outreach_events e WHERE e.broker_id IN (SELECT l.broker_id FROM latest l) GROUP BY e.broker_id),
 calls AS (
  SELECT DISTINCT c.user_id FROM public.call_records c
  WHERE c.user_id IN (SELECT l.broker_id FROM latest l) AND coalesce(c.duration_seconds,0) >= 10 AND c.status IS DISTINCT FROM 'failed')
 SELECT count(*),
  count(*) FILTER (WHERE l.ds IN ('delivered','read')), count(*) FILTER (WHERE l.ds='read'), count(*) FILTER (WHERE l.ds='failed'),
  count(*) FILTER (WHERE ev.replied OR ev.pos OR ev.opt OR ev.neg), count(*) FILTER (WHERE ev.pos), count(*) FILTER (WHERE ev.neg AND NOT coalesce(ev.pos,false)),
  count(*) FILTER (WHERE ca.user_id IS NOT NULL), count(*) FILTER (WHERE ev.opt),
  count(*) FILTER (WHERE ev.auto), count(*) FILTER (WHERE ev.link),
  count(*) FILTER (WHERE ev.login OR j.first_otp_login_at IS NOT NULL)
 FROM latest l LEFT JOIN ev ON ev.broker_id=l.broker_id LEFT JOIN calls ca ON ca.user_id=l.broker_id
 LEFT JOIN public.broker_outreach_journeys j ON j.broker_id=l.broker_id;
END $$;
REVOKE ALL ON FUNCTION public.super_admin_invite_funnel(timestamptz, timestamptz) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.super_admin_invite_funnel(timestamptz, timestamptz) TO authenticated;
INSERT INTO public.deploy_migrations_applied(name) VALUES ('20261224700000_invite_funnel_to') ON CONFLICT DO NOTHING;
