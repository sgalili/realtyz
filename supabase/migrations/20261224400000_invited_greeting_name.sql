-- The sign-in page greets an invited broker by his own name ("אייל קונפינו, כבר יצרנו לך חשבון"), so he knows it is
-- meant for him. Only from his personal demo code or the broker id in his invitation link, only for invited brokers,
-- and only the name (the one from his automatic greeting when there is one, otherwise his profile name).
CREATE OR REPLACE FUNCTION public.invited_greeting_name(_code text DEFAULT NULL, _broker uuid DEFAULT NULL)
RETURNS text
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  WITH who AS (
    SELECT coalesce(_broker, (SELECT l.user_id FROM public.demo_links l WHERE l.code = _code AND _code ~ '^[A-Za-z0-9]{6,16}$')) AS id
  )
  SELECT nullif(btrim(coalesce(
    (SELECT e.detail->>'name' FROM public.broker_outreach_events e, who WHERE e.broker_id = who.id AND e.kind = 'contact_name_from_auto_reply' ORDER BY e.created_at DESC LIMIT 1),
    (SELECT p.full_name FROM public.profiles p, who WHERE p.id = who.id))), '')
  FROM who
  WHERE who.id IS NOT NULL AND EXISTS (SELECT 1 FROM public.broker_outreach_journeys j WHERE j.broker_id = who.id AND j.opted_out_at IS NULL)
$$;
REVOKE ALL ON FUNCTION public.invited_greeting_name(text, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.invited_greeting_name(text, uuid) TO anon, authenticated, service_role;

NOTIFY pgrst, 'reload schema';
INSERT INTO public.deploy_migrations_applied(name) VALUES ('20261224400000_invited_greeting_name') ON CONFLICT DO NOTHING;
