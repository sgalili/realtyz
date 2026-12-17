-- Rita's WhatsApp welcome to every new self registered user: a single settings row (off until the Super Admin turns it on) and one row per user it was sent to.
CREATE TABLE IF NOT EXISTS public.welcome_whatsapp_settings (
  id boolean PRIMARY KEY DEFAULT true CHECK (id),
  enabled boolean NOT NULL DEFAULT false,
  delay_minutes integer NOT NULL DEFAULT 20 CHECK (delay_minutes BETWEEN 0 AND 1440),
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid
);
INSERT INTO public.welcome_whatsapp_settings(id) VALUES (true) ON CONFLICT DO NOTHING;

CREATE TABLE IF NOT EXISTS public.welcome_whatsapp_sends (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  status text NOT NULL,
  via text,
  message_id text,
  error text,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.welcome_whatsapp_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.welcome_whatsapp_sends ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "super admin reads welcome settings" ON public.welcome_whatsapp_settings;
CREATE POLICY "super admin reads welcome settings" ON public.welcome_whatsapp_settings FOR SELECT TO authenticated USING (public.has_role(auth.uid(), 'super_admin'::app_role));
DROP POLICY IF EXISTS "super admin reads welcome sends" ON public.welcome_whatsapp_sends;
CREATE POLICY "super admin reads welcome sends" ON public.welcome_whatsapp_sends FOR SELECT TO authenticated USING (public.has_role(auth.uid(), 'super_admin'::app_role));

INSERT INTO public.deploy_migrations_applied(name) VALUES ('20261218000000_welcome_whatsapp') ON CONFLICT DO NOTHING;
