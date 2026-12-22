-- Rita never leaves an engaged person hanging: when Rita spoke last and the person went quiet,
-- she follows up after 4 hours, then 1 day, then 3 days (Sun to Thu, 9:00 to 20:00 Israel time).
-- It stops once the person replies, says no or asks to be removed, or after 3 follow-ups.
CREATE TABLE IF NOT EXISTS public.rita_stall_followups (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  since_user_at timestamptz NOT NULL,
  attempt int NOT NULL CHECK (attempt BETWEEN 1 AND 3),
  status text NOT NULL DEFAULT 'claimed' CHECK (status IN ('claimed','sent','failed')),
  via text,
  offer text,
  message_id text,
  error text,
  claimed_at timestamptz NOT NULL DEFAULT now(),
  sent_at timestamptz,
  CONSTRAINT rita_stall_followups_once UNIQUE (user_id, since_user_at, attempt)
);
ALTER TABLE public.rita_stall_followups ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS rita_stall_followups_super_admin_read ON public.rita_stall_followups;
CREATE POLICY rita_stall_followups_super_admin_read ON public.rita_stall_followups FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.user_roles r WHERE r.user_id = auth.uid() AND r.role = 'super_admin'));

CREATE OR REPLACE FUNCTION public.claim_rita_stall_followups(_limit int DEFAULT 10)
RETURNS TABLE(followup_id uuid, user_id uuid, phone text, attempt int, window_open boolean, first_name text, gender text, logged_in boolean, has_whatsapp boolean, has_listings boolean, last_user_text text)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE il timestamp := (now() AT TIME ZONE 'Asia/Jerusalem');
BEGIN
  IF auth.role() IS DISTINCT FROM 'service_role' AND current_user NOT IN ('postgres','supabase_admin') THEN RAISE EXCEPTION 'forbidden' USING ERRCODE='42501'; END IF;
  -- Only Sunday to Thursday, 9:00 to 20:00 Israel time.
  IF extract(dow FROM il) NOT BETWEEN 0 AND 4 OR il::time < time '09:00' OR il::time >= time '20:00' THEN RETURN; END IF;
  -- Claims are released when a send could not go out yet (for example the template awaits approval).
  DELETE FROM public.rita_stall_followups f WHERE f.status = 'claimed' AND f.claimed_at < now() - interval '30 minutes';
  RETURN QUERY
  WITH sess AS (
    SELECT s.user_id AS uid, max(s.last_message_at) AS last_any_at, max(s.phone) FILTER (WHERE s.channel = 'whatsapp') AS wa_phone,
           bool_or(s.mode IS DISTINCT FROM 'ai') AS human
    FROM public.rita_live_sessions s
    WHERE s.user_id IS NOT NULL AND s.channel IN ('whatsapp','sidebar')
    GROUP BY s.user_id
  ), lu AS (
    SELECT DISTINCT ON (s.user_id) s.user_id AS uid, m.created_at AS last_user_at, m.content AS last_user_text
    FROM public.rita_live_messages m JOIN public.rita_live_sessions s ON s.id = m.session_id
    WHERE m.role = 'user' AND s.user_id IS NOT NULL
    ORDER BY s.user_id, m.created_at DESC
  ), c AS (
    SELECT p.id AS uid, sess.last_any_at, lu.last_user_at, lu.last_user_text,
           NULLIF(regexp_replace(COALESCE(sess.wa_phone, p.phone, ''), '\D', '', 'g'), '') AS raw_phone,
           p.full_name, p.gender, p.last_sign_in_at, p.whatsapp_provider,
           (SELECT count(*) FROM public.rita_stall_followups f WHERE f.user_id = p.id AND f.since_user_at = lu.last_user_at AND f.status IN ('sent','claimed')) AS n,
           (SELECT max(COALESCE(f.sent_at, f.claimed_at)) FROM public.rita_stall_followups f WHERE f.user_id = p.id AND f.since_user_at = lu.last_user_at) AS last_sent,
           (SELECT count(*) FROM public.rita_stall_followups f WHERE f.user_id = p.id AND f.status = 'sent' AND f.sent_at > now() - interval '7 days') AS week_sent
    FROM sess JOIN lu ON lu.uid = sess.uid JOIN public.profiles p ON p.id = sess.uid
    WHERE NOT sess.human
      AND sess.last_any_at > lu.last_user_at                 -- Rita spoke last
      AND lu.last_user_at > now() - interval '30 days'
      AND p.archived_at IS NULL AND COALESCE(p.is_suspended, false) = false
      AND NOT EXISTS (SELECT 1 FROM public.user_roles r WHERE r.user_id = p.id AND r.role = 'super_admin')
      AND NOT EXISTS (SELECT 1 FROM public.broker_outreach_journeys j WHERE j.broker_id = p.id AND j.opted_out_at IS NOT NULL)
      -- A clear no or a removal request ends the follow-ups.
      AND lu.last_user_text !~* '(הסר|תסיר|לא מעוניין|לא מעוניינת|לא רלוונטי|תפסיק|תפסיקי|אל תשלח|אל תכתב|לא עכשיו|בפעם אחרת|^\s*לא\s*[.!]*\s*$|stop)'
  ), d AS (
    SELECT c.*, ('972' || right(c.raw_phone, 9)) AS phone972
    FROM c
    WHERE c.raw_phone IS NOT NULL AND right(c.raw_phone, 9) ~ '^5\d{8}$'
      AND NOT EXISTS (SELECT 1 FROM public.contact_suppressions cs WHERE cs.lifted_at IS NULL AND (cs.user_id = c.uid OR cs.phone_key = right(c.raw_phone, 9)))
      AND c.week_sent < 3
      AND ((c.n = 0 AND c.last_any_at <= now() - interval '4 hours')
        OR (c.n = 1 AND c.last_sent <= now() - interval '1 day')
        OR (c.n = 2 AND c.last_sent <= now() - interval '3 days'))
    ORDER BY c.last_user_at DESC
    LIMIT GREATEST(1, LEAST(_limit, 25))
  ), ins AS (
    INSERT INTO public.rita_stall_followups(user_id, since_user_at, attempt)
    SELECT d.uid, d.last_user_at, d.n + 1 FROM d
    ON CONFLICT ON CONSTRAINT rita_stall_followups_once DO NOTHING
    RETURNING id, rita_stall_followups.user_id AS uid, rita_stall_followups.attempt AS att
  )
  SELECT ins.id, d.uid, d.phone972, ins.att,
         d.last_user_at > now() - interval '23 hours',
         NULLIF(split_part(trim(COALESCE(d.full_name, '')), ' ', 1), ''),
         d.gender::text, d.last_sign_in_at IS NOT NULL, d.whatsapp_provider IS NOT NULL,
         EXISTS (SELECT 1 FROM public.listings l WHERE l.user_id = d.uid OR l.owner_id = d.uid),
         left(d.last_user_text, 300)
  FROM ins JOIN d ON d.uid = ins.uid;
END $$;
REVOKE ALL ON FUNCTION public.claim_rita_stall_followups(int) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_rita_stall_followups(int) TO service_role;

NOTIFY pgrst, 'reload schema';
INSERT INTO public.deploy_migrations_applied(name) VALUES ('20261222500000_rita_stall_followups') ON CONFLICT DO NOTHING;
