CREATE TABLE public.invite_simulation_runs (
  user_id uuid PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
  armed_at timestamptz NOT NULL DEFAULT now(),
  logged_in_at timestamptz,
  voice_status text NOT NULL DEFAULT 'armed',
  voice_message_id text,
  last_error text,
  updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.invite_simulation_runs ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.invite_simulation_runs FROM anon, authenticated;
GRANT SELECT ON public.invite_simulation_runs TO authenticated;
GRANT ALL ON public.invite_simulation_runs TO service_role;
CREATE POLICY "Super admins read own simulation" ON public.invite_simulation_runs FOR SELECT TO authenticated
  USING (user_id = auth.uid() AND public.has_role(auth.uid(), 'super_admin'));