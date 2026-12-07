CREATE TABLE public.personal_wa_phone_verifications (user_id uuid PRIMARY KEY, phone text NOT NULL, verified_at timestamptz NOT NULL DEFAULT now());
GRANT ALL ON public.personal_wa_phone_verifications TO service_role;
ALTER TABLE public.personal_wa_phone_verifications ENABLE ROW LEVEL SECURITY;