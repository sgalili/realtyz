-- Reply signals per invited broker for the waiting list filters: answered yes, answered no or asked to be removed,
-- and how many messages the WhatsApp chat holds (both sides; 4 or more means a real conversation, 3 is usually an auto reply).
CREATE OR REPLACE FUNCTION public.super_admin_broker_reply_signals()
RETURNS TABLE(broker_id uuid, positive boolean, negative boolean, messages integer)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public AS $$
BEGIN
 IF NOT public.has_role(auth.uid(),'super_admin') THEN RAISE EXCEPTION 'forbidden' USING ERRCODE='42501'; END IF;
 RETURN QUERY
 WITH ev AS (
  SELECT e.broker_id,
   bool_or(e.kind IN ('positive_reply','initial_reply_accepted','login_link_requested')) pos,
   bool_or(e.kind IN ('opt_out','login_link_declined','decline_farewell_sent')) neg
  FROM public.broker_outreach_events e GROUP BY e.broker_id
 ), msg AS (
  SELECT s.user_id, count(m.*)::int n
  FROM public.rita_live_sessions s JOIN public.rita_live_messages m ON m.session_id=s.id
  WHERE s.user_id IS NOT NULL AND s.channel='whatsapp' GROUP BY s.user_id
 ), ids AS (
  SELECT ev.broker_id id FROM ev UNION SELECT msg.user_id FROM msg UNION SELECT j.broker_id FROM public.broker_outreach_journeys j WHERE j.opted_out_at IS NOT NULL
 )
 SELECT ids.id,
  coalesce(ev.pos,false) AND NOT (coalesce(ev.neg,false) OR j.opted_out_at IS NOT NULL),
  coalesce(ev.neg,false) OR j.opted_out_at IS NOT NULL,
  coalesce(msg.n,0)
 FROM ids LEFT JOIN ev ON ev.broker_id=ids.id LEFT JOIN msg ON msg.user_id=ids.id
  LEFT JOIN public.broker_outreach_journeys j ON j.broker_id=ids.id;
END $$;
REVOKE ALL ON FUNCTION public.super_admin_broker_reply_signals() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.super_admin_broker_reply_signals() TO authenticated;

INSERT INTO public.deploy_migrations_applied(name) VALUES ('20261220380000_broker_reply_signals') ON CONFLICT DO NOTHING;
