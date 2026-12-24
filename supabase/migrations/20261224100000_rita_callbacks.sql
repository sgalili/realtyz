-- Rita comes back at the time the person agreed on ("I'm driving" -> "in an hour?" -> "yes"),
-- and continues the conversation from the point where it stopped. One pending callback per person.
CREATE TABLE IF NOT EXISTS public.rita_callbacks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  phone text NOT NULL,
  due_at timestamptz NOT NULL,
  message text NOT NULL,
  source_message_id text,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','sending','sent','cancelled','failed')),
  via text,
  message_id text,
  error text,
  created_at timestamptz NOT NULL DEFAULT now(),
  sent_at timestamptz
);
CREATE UNIQUE INDEX IF NOT EXISTS rita_callbacks_one_pending ON public.rita_callbacks(user_id) WHERE status = 'pending';
CREATE INDEX IF NOT EXISTS rita_callbacks_due ON public.rita_callbacks(due_at) WHERE status = 'pending';
ALTER TABLE public.rita_callbacks ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS rita_callbacks_super_admin_read ON public.rita_callbacks;
CREATE POLICY rita_callbacks_super_admin_read ON public.rita_callbacks FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.user_roles r WHERE r.user_id = auth.uid() AND r.role = 'super_admin'));

-- Due callbacks, claimed once. A person who wrote again since it was agreed is already back: cancelled.
-- Never at night or on Shabbat: a due callback waits for 08:00 to 22:00, Sunday to Friday 15:00.
CREATE OR REPLACE FUNCTION public.claim_rita_callbacks(_limit int DEFAULT 10)
RETURNS TABLE(callback_id uuid, user_id uuid, phone text, message text, window_open boolean, first_name text)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE il timestamp := (now() AT TIME ZONE 'Asia/Jerusalem');
BEGIN
  IF auth.role() IS DISTINCT FROM 'service_role' AND current_user NOT IN ('postgres','supabase_admin') THEN RAISE EXCEPTION 'forbidden' USING ERRCODE='42501'; END IF;
  UPDATE public.rita_callbacks c SET status = 'cancelled', error = 'he wrote again before the agreed time'
  WHERE c.status = 'pending' AND EXISTS (
    SELECT 1 FROM public.rita_live_messages m JOIN public.rita_live_sessions s ON s.id = m.session_id
    WHERE s.user_id = c.user_id AND m.role = 'user' AND m.created_at > c.created_at + interval '5 seconds');
  UPDATE public.rita_callbacks c SET status = 'cancelled', error = 'removed or blocked'
  WHERE c.status = 'pending' AND (public.contact_send_blocked(c.phone, c.user_id, false)
    OR EXISTS (SELECT 1 FROM public.broker_outreach_journeys j WHERE j.broker_id = c.user_id AND j.opted_out_at IS NOT NULL));
  IF il::time < time '08:00' OR il::time >= time '22:00' OR extract(dow FROM il) = 6 OR (extract(dow FROM il) = 5 AND il::time >= time '15:00') THEN RETURN; END IF;
  RETURN QUERY
  WITH due AS (
    SELECT c.id FROM public.rita_callbacks c
    WHERE c.status = 'pending' AND c.due_at <= now()
    ORDER BY c.due_at LIMIT greatest(1, least(_limit, 50))
    FOR UPDATE SKIP LOCKED
  ), claimed AS (
    UPDATE public.rita_callbacks c SET status = 'sending' FROM due WHERE c.id = due.id
    RETURNING c.id, c.user_id, c.phone, c.message
  )
  SELECT cl.id, cl.user_id, cl.phone, cl.message,
         COALESCE((SELECT max(m.created_at) FROM public.rita_live_messages m JOIN public.rita_live_sessions s ON s.id = m.session_id
                   WHERE s.user_id = cl.user_id AND m.role = 'user') > now() - interval '23 hours 30 minutes', false),
         NULLIF(split_part(btrim(COALESCE(p.full_name, '')), ' ', 1), '')
  FROM claimed cl JOIN public.profiles p ON p.id = cl.user_id;
END $$;
REVOKE ALL ON FUNCTION public.claim_rita_callbacks(int) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_rita_callbacks(int) TO service_role;

NOTIFY pgrst, 'reload schema';
INSERT INTO public.deploy_migrations_applied(name) VALUES ('20261224100000_rita_callbacks') ON CONFLICT DO NOTHING;
