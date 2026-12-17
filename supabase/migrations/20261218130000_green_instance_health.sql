-- Health of every Green API instance (API created or manual), so the Super Admin hears once when one disconnects,
-- gets blocked or its subscription ends, and once more when it is back.
CREATE TABLE IF NOT EXISTS public.green_instance_health (
  instance_id text PRIMARY KEY,
  label text,
  problem text,
  detail text,
  expires_at timestamptz,
  alerted_at timestamptz,
  checked_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.green_instance_health ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS green_instance_health_super_admin_read ON public.green_instance_health;
CREATE POLICY green_instance_health_super_admin_read ON public.green_instance_health
  FOR SELECT TO authenticated USING (public.has_role(auth.uid(), 'super_admin'));

INSERT INTO public.deploy_migrations_applied(name) VALUES ('20261218130000_green_instance_health') ON CONFLICT DO NOTHING;
