-- Super Admin: the invitation funnel per template, each broker counted once by the latest invitation sent to them.
CREATE OR REPLACE FUNCTION public.super_admin_invite_funnel()
RETURNS TABLE(template_name text, first_sent timestamptz, sent bigint, delivered bigint, read bigint, failed bigint, replied bigint,
  positive bigint, opted_out bigint, auto_reply bigint, link_requested bigint, logged_in bigint)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public AS $$
BEGIN
 IF NOT public.has_role(auth.uid(),'super_admin') THEN RAISE EXCEPTION 'forbidden' USING ERRCODE='42501'; END IF;
 RETURN QUERY
 WITH latest AS (
  SELECT DISTINCT ON (s.broker_id) s.broker_id, s.template_name tpl, s.delivery_status ds, s.created_at
  FROM public.broker_invitation_sends s WHERE s.message_id IS NOT NULL ORDER BY s.broker_id, s.created_at DESC),
 ev AS (
  SELECT e.broker_id,
   bool_or(e.kind IN ('initial_reply_accepted','positive_reply','opt_out','decline_farewell_sent','login_link_requested')) replied,
   bool_or(e.kind='positive_reply') pos, bool_or(e.kind='opt_out') opt, bool_or(e.kind='auto_reply_detected') auto,
   bool_or(e.kind='login_link_requested') link, bool_or(e.kind='first_otp_login') login
  FROM public.broker_outreach_events e WHERE e.broker_id IN (SELECT l.broker_id FROM latest l) GROUP BY e.broker_id)
 SELECT coalesce(l.tpl,'?'), min(l.created_at), count(*),
  count(*) FILTER (WHERE l.ds IN ('delivered','read')), count(*) FILTER (WHERE l.ds='read'), count(*) FILTER (WHERE l.ds='failed'),
  count(*) FILTER (WHERE ev.replied OR ev.pos OR ev.opt), count(*) FILTER (WHERE ev.pos), count(*) FILTER (WHERE ev.opt),
  count(*) FILTER (WHERE ev.auto), count(*) FILTER (WHERE ev.link),
  count(*) FILTER (WHERE ev.login OR j.first_otp_login_at IS NOT NULL)
 FROM latest l LEFT JOIN ev ON ev.broker_id=l.broker_id LEFT JOIN public.broker_outreach_journeys j ON j.broker_id=l.broker_id
 GROUP BY coalesce(l.tpl,'?') ORDER BY min(l.created_at);
END $$;
REVOKE ALL ON FUNCTION public.super_admin_invite_funnel() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.super_admin_invite_funnel() TO authenticated;

-- A Yad2 recheck whose different number was then applied to the card also counts as verified for the invitation stack.
CREATE OR REPLACE FUNCTION public.super_admin_broker_wa_rechecked()
RETURNS TABLE(broker_id uuid)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public AS $$
BEGIN
 IF NOT public.has_role(auth.uid(),'super_admin') THEN RAISE EXCEPTION 'forbidden' USING ERRCODE='42501'; END IF;
 RETURN QUERY SELECT l.broker_id FROM (
   SELECT DISTINCT ON (s.broker_id) s.broker_id, s.result, s.fixed_at
   FROM public.broker_wa_audit_samples s
   WHERE s.result IS NOT NULL
   ORDER BY s.broker_id, s.checked_at DESC NULLS LAST, s.created_at DESC
 ) l WHERE l.result = 'match' OR (l.result = 'mismatch' AND l.fixed_at IS NOT NULL);
END $$;
REVOKE ALL ON FUNCTION public.super_admin_broker_wa_rechecked() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.super_admin_broker_wa_rechecked() TO authenticated;

INSERT INTO public.deploy_migrations_applied(name) VALUES ('20261220360000_invite_funnel') ON CONFLICT DO NOTHING;
