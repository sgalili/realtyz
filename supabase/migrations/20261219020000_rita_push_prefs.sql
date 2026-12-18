-- What each user agreed to get from Rita's proactive WhatsApp follow-ups, and when.
-- status: unknown (never asked), asked (permission question sent), ok (agreed), choosing (going over the options),
-- custom (picked topics/time), stopped (no proactive messages at all).
CREATE TABLE IF NOT EXISTS public.rita_push_prefs (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  phone text,
  channel text NOT NULL DEFAULT 'official' CHECK (channel IN ('official', 'personal')),
  status text NOT NULL DEFAULT 'unknown' CHECK (status IN ('unknown', 'asked', 'ok', 'choosing', 'custom', 'stopped')),
  topics text[] NOT NULL DEFAULT ARRAY['open', 'tips', 'leads'],
  preferred_window text NOT NULL DEFAULT 'any' CHECK (preferred_window IN ('any', 'morning', 'noon', 'evening')),
  asked_at timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS rita_push_prefs_phone_idx ON public.rita_push_prefs (phone);
ALTER TABLE public.rita_push_prefs ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS rita_push_prefs_own_read ON public.rita_push_prefs;
CREATE POLICY rita_push_prefs_own_read ON public.rita_push_prefs FOR SELECT TO authenticated USING (user_id = auth.uid());
DROP POLICY IF EXISTS rita_push_prefs_own_update ON public.rita_push_prefs;
CREATE POLICY rita_push_prefs_own_update ON public.rita_push_prefs FOR UPDATE TO authenticated USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());

INSERT INTO public.deploy_migrations_applied(name) VALUES ('20261219020000_rita_push_prefs') ON CONFLICT DO NOTHING;
