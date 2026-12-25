-- "Your account is ready" sends by banner (A/B/C, chosen by the broker id): how many signed in or asked to stop after it.
CREATE OR REPLACE FUNCTION public.super_admin_account_ready_variants()
RETURNS TABLE(banner text, sent bigint, replied bigint, logged_in bigint, opted_out bigint)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $$
BEGIN
 IF NOT public.has_role(auth.uid(),'super_admin') THEN RAISE EXCEPTION 'forbidden' USING ERRCODE='42501'; END IF;
 RETURN QUERY
 WITH s AS (
  SELECT DISTINCT ON (e.broker_id) e.broker_id, coalesce(e.detail->>'variant','A') v, e.created_at at
  FROM public.broker_outreach_events e WHERE e.kind='account_ready_sent' ORDER BY e.broker_id, e.created_at)
 SELECT s.v::text, count(*),
  count(*) FILTER (WHERE EXISTS (SELECT 1 FROM public.broker_outreach_events x WHERE x.broker_id=s.broker_id AND x.created_at>s.at AND x.kind IN ('positive_reply','initial_reply_accepted','login_link_requested'))),
  count(*) FILTER (WHERE EXISTS (SELECT 1 FROM public.broker_outreach_events x WHERE x.broker_id=s.broker_id AND x.created_at>s.at AND x.kind='first_otp_login') OR j.first_otp_login_at > s.at),
  count(*) FILTER (WHERE EXISTS (SELECT 1 FROM public.broker_outreach_events x WHERE x.broker_id=s.broker_id AND x.created_at>s.at AND x.kind IN ('opt_out','decline_farewell_sent')))
 FROM s LEFT JOIN public.broker_outreach_journeys j ON j.broker_id=s.broker_id
 GROUP BY 1 ORDER BY 1;
END $$;
REVOKE ALL ON FUNCTION public.super_admin_account_ready_variants() FROM public, anon;
GRANT EXECUTE ON FUNCTION public.super_admin_account_ready_variants() TO authenticated;

-- Who should get it: said yes (or asked for the link), never signed in, did not ask to stop, no follow-up yet, quiet over 23 hours.
CREATE OR REPLACE FUNCTION public.super_admin_account_ready_candidates()
RETURNS TABLE(broker_id uuid, full_name text, last_activity timestamptz)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $$
BEGIN
 IF NOT public.has_role(auth.uid(),'super_admin') THEN RAISE EXCEPTION 'forbidden' USING ERRCODE='42501'; END IF;
 RETURN QUERY
 WITH ev AS (
  SELECT e.broker_id b,
   bool_or(e.kind IN ('initial_reply_accepted','positive_reply','login_link_requested')) pos,
   bool_or(e.kind IN ('first_otp_login','opt_out','decline_farewell_sent','account_ready_sent')) stop,
   bool_or(e.kind ILIKE '%followup%') fu, max(e.created_at) le
  FROM public.broker_outreach_events e GROUP BY e.broker_id)
 SELECT ev.b, p.full_name::text, ev.le
 FROM ev JOIN public.profiles p ON p.id=ev.b LEFT JOIN public.broker_outreach_journeys j ON j.broker_id=ev.b
 WHERE ev.pos AND NOT ev.stop AND NOT ev.fu AND j.first_otp_login_at IS NULL AND j.opted_out_at IS NULL AND ev.le < now()-interval '23 hours'
 ORDER BY ev.le DESC;
END $$;
REVOKE ALL ON FUNCTION public.super_admin_account_ready_candidates() FROM public, anon;
GRANT EXECUTE ON FUNCTION public.super_admin_account_ready_candidates() TO authenticated;
INSERT INTO public.deploy_migrations_applied(name) VALUES ('20261225300000_account_ready_variants') ON CONFLICT DO NOTHING;
