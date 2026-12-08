CREATE TABLE public.personal_wa_link_progress (
  user_id uuid NOT NULL,
  workspace_owner_id uuid NOT NULL,
  phone text NOT NULL,
  otp_sent_at timestamptz,
  otp_channel text,
  pairing_code text,
  code_issued_at timestamptz,
  phase_started_at timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, workspace_owner_id)
);
GRANT ALL ON public.personal_wa_link_progress TO service_role;
ALTER TABLE public.personal_wa_link_progress ENABLE ROW LEVEL SECURITY;