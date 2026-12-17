-- Rita's single nudge a few hours before a user's 24 hour WhatsApp window closes, only when something is still open.
-- One settings row (off until the Super Admin turns it on) and one row per window (keyed by the user's last message).
CREATE TABLE IF NOT EXISTS public.rita_window_nudge_settings (
  id boolean PRIMARY KEY DEFAULT true CHECK (id),
  enabled boolean NOT NULL DEFAULT false,
  hours_before integer NOT NULL DEFAULT 4 CHECK (hours_before BETWEEN 1 AND 12),
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid
);
INSERT INTO public.rita_window_nudge_settings(id) VALUES (true) ON CONFLICT DO NOTHING;

CREATE TABLE IF NOT EXISTS public.rita_window_nudges (
  anchor_message_id uuid PRIMARY KEY,
  session_id uuid NOT NULL,
  user_id uuid REFERENCES auth.users(id) ON DELETE CASCADE,
  status text NOT NULL,
  text text,
  reason text,
  message_id text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS rita_window_nudges_created_idx ON public.rita_window_nudges(created_at DESC);

ALTER TABLE public.rita_window_nudge_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.rita_window_nudges ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "super admin reads window nudge settings" ON public.rita_window_nudge_settings;
CREATE POLICY "super admin reads window nudge settings" ON public.rita_window_nudge_settings FOR SELECT TO authenticated USING (public.has_role(auth.uid(), 'super_admin'::app_role));
DROP POLICY IF EXISTS "super admin reads window nudges" ON public.rita_window_nudges;
CREATE POLICY "super admin reads window nudges" ON public.rita_window_nudges FOR SELECT TO authenticated USING (public.has_role(auth.uid(), 'super_admin'::app_role));

INSERT INTO public.deploy_migrations_applied(name) VALUES ('20261218060000_rita_window_nudge') ON CONFLICT DO NOTHING;
