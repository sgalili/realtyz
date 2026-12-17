-- Rita invites a Super Admin approved and scheduled for an exact day and hour.
CREATE TABLE IF NOT EXISTS public.rita_scheduled_invites (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  text text NOT NULL,
  send_at timestamptz NOT NULL,
  created_by uuid,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','processing','sent','failed','cancelled')),
  result jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  sent_at timestamptz
);
CREATE INDEX IF NOT EXISTS rita_scheduled_invites_due ON public.rita_scheduled_invites (status, send_at);
ALTER TABLE public.rita_scheduled_invites ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS rita_scheduled_invites_admin ON public.rita_scheduled_invites;
CREATE POLICY rita_scheduled_invites_admin ON public.rita_scheduled_invites FOR SELECT TO authenticated USING (public.has_role(auth.uid(), 'super_admin'));
GRANT SELECT ON public.rita_scheduled_invites TO authenticated;
GRANT ALL ON public.rita_scheduled_invites TO service_role;

INSERT INTO public.deploy_migrations_applied(name) VALUES ('20261218090000_rita_scheduled_invites') ON CONFLICT DO NOTHING;
