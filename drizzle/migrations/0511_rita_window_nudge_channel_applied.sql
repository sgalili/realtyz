-- The nudge can go from Rita's official number (before the 24 hour window closes) or from the Super Admin's personal
-- WhatsApp (a chosen number of hours after the user's last message), signed by Rita or by the Super Admin.
ALTER TABLE public.rita_window_nudge_settings ADD COLUMN IF NOT EXISTS via text NOT NULL DEFAULT 'official';
ALTER TABLE public.rita_window_nudge_settings ADD COLUMN IF NOT EXISTS as_who text NOT NULL DEFAULT 'rita';
ALTER TABLE public.rita_window_nudge_settings ADD COLUMN IF NOT EXISTS after_hours integer NOT NULL DEFAULT 24;
DO $$ BEGIN
  ALTER TABLE public.rita_window_nudge_settings ADD CONSTRAINT rita_window_nudge_via_check CHECK (via IN ('official','personal'));
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE public.rita_window_nudge_settings ADD CONSTRAINT rita_window_nudge_as_who_check CHECK (as_who IN ('rita','me'));
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE public.rita_window_nudge_settings ADD CONSTRAINT rita_window_nudge_after_hours_check CHECK (after_hours BETWEEN 1 AND 336);
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

INSERT INTO public.deploy_migrations_applied(name) VALUES ('20261218140000_rita_window_nudge_channel') ON CONFLICT DO NOTHING;
