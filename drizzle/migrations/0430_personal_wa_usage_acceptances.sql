CREATE TABLE public.personal_wa_usage_acceptances (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid(),
  workspace_owner_id uuid NOT NULL,
  phone text NOT NULL,
  rules_version text NOT NULL DEFAULT 'v1',
  accepted_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT ON public.personal_wa_usage_acceptances TO authenticated;
GRANT ALL ON public.personal_wa_usage_acceptances TO service_role;
ALTER TABLE public.personal_wa_usage_acceptances ENABLE ROW LEVEL SECURITY;
CREATE POLICY "own acceptances read" ON public.personal_wa_usage_acceptances FOR SELECT TO authenticated USING (user_id = auth.uid());
CREATE POLICY "own acceptances insert" ON public.personal_wa_usage_acceptances FOR INSERT TO authenticated WITH CHECK (user_id = auth.uid() AND phone ~ '^9725\d{8}$');
CREATE INDEX ON public.personal_wa_usage_acceptances (user_id, phone);