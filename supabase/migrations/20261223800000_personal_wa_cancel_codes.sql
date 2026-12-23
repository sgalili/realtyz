-- One pending SMS code per user for cancelling the personal WhatsApp; only the grow-payments function (service role) reads it.
CREATE TABLE IF NOT EXISTS public.personal_wa_cancel_codes (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  code_hash text NOT NULL,
  sent_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL,
  attempts int NOT NULL DEFAULT 0
);
ALTER TABLE public.personal_wa_cancel_codes ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.personal_wa_cancel_codes FROM anon, authenticated;
NOTIFY pgrst, 'reload schema';
INSERT INTO public.deploy_migrations_applied(name) VALUES ('20261223800000_personal_wa_cancel_codes') ON CONFLICT DO NOTHING;
