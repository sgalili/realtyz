-- Invitation funnel by version: the template and the banner (A/B, chosen by the broker id) of each broker's latest invitation in the range.
CREATE OR REPLACE FUNCTION public.super_admin_invite_funnel_variants(_from timestamptz DEFAULT NULL, _to timestamptz DEFAULT NULL)
RETURNS TABLE(template_name text, banner text, sent bigint, delivered bigint, read bigint, replied bigint, positive bigint, opted_out bigint, logged_in bigint)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $$
BEGIN
 IF NOT public.has_role(auth.uid(),'super_admin') THEN RAISE EXCEPTION 'forbidden' USING ERRCODE='42501'; END IF;
 RETURN QUERY
 WITH latest AS (
  SELECT DISTINCT ON (s.broker_id) s.broker_id, s.delivery_status ds, s.template_name tn
  FROM public.broker_invitation_sends s
  WHERE s.message_id IS NOT NULL AND (_from IS NULL OR s.created_at >= _from) AND (_to IS NULL OR s.created_at < _to)
  ORDER BY s.broker_id, s.created_at DESC),
 ev AS (
  SELECT e.broker_id,
   bool_or(e.kind IN ('initial_reply_accepted','positive_reply','opt_out','decline_farewell_sent','login_link_requested')) replied,
   bool_or(e.kind IN ('positive_reply','initial_reply_accepted')) pos,
   bool_or(e.kind='opt_out' AND coalesce(e.detail->>'reason','removal_request')='removal_request') opt,
   bool_or(e.kind='first_otp_login') login
  FROM public.broker_outreach_events e WHERE e.broker_id IN (SELECT l.broker_id FROM latest l) GROUP BY e.broker_id)
 SELECT coalesce(l.tn,'')::text,
  (CASE WHEN (SELECT sum(ascii(c)) FROM regexp_split_to_table(l.broker_id::text,'') c) % 2 = 0 THEN 'A' ELSE 'B' END)::text,
  count(*), count(*) FILTER (WHERE l.ds IN ('delivered','read')), count(*) FILTER (WHERE l.ds='read'),
  count(*) FILTER (WHERE ev.replied), count(*) FILTER (WHERE ev.pos), count(*) FILTER (WHERE ev.opt),
  count(*) FILTER (WHERE ev.login OR j.first_otp_login_at IS NOT NULL)
 FROM latest l LEFT JOIN ev ON ev.broker_id=l.broker_id
 LEFT JOIN public.broker_outreach_journeys j ON j.broker_id=l.broker_id
 GROUP BY 1, 2 ORDER BY 3 DESC;
END $$;
REVOKE ALL ON FUNCTION public.super_admin_invite_funnel_variants(timestamptz, timestamptz) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.super_admin_invite_funnel_variants(timestamptz, timestamptz) TO authenticated;
INSERT INTO public.deploy_migrations_applied(name) VALUES ('20261225200000_invite_funnel_variants') ON CONFLICT DO NOTHING;
