-- Answers the TORAFF team gives to questions Rita escalated. Rita reads the active ones on every reply, so she learns once and answers alone next time.
CREATE TABLE IF NOT EXISTS public.rita_team_answers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  question text NOT NULL,
  answer text NOT NULL,
  notification_id uuid NULL,
  created_by uuid NULL,
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.rita_team_answers ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Super admins manage team answers" ON public.rita_team_answers;
CREATE POLICY "Super admins manage team answers" ON public.rita_team_answers FOR ALL TO authenticated
  USING (public.has_role(auth.uid(), 'super_admin'::app_role))
  WITH CHECK (public.has_role(auth.uid(), 'super_admin'::app_role));
CREATE INDEX IF NOT EXISTS rita_team_answers_recent ON public.rita_team_answers (created_at DESC) WHERE active;

INSERT INTO public.deploy_migrations_applied(name) VALUES ('20261218200000_rita_team_answers') ON CONFLICT DO NOTHING;
