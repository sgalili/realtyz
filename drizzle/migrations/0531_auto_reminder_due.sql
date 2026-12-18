-- When the automatic 24 hour reminder will go out to each invited broker, for the countdown on the reminder button.
CREATE OR REPLACE FUNCTION public.admin_auto_reminder_due()
RETURNS TABLE(user_id uuid, due_at timestamptz)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
  SELECT DISTINCT ON (r.workspace_owner_id) r.workspace_owner_id, r.due_at
  FROM public.broker_outreach_recovery_jobs r
  WHERE public.has_role(auth.uid(),'super_admin')
    AND r.kind='nonresponse_24h' AND r.status='pending' AND r.response_received_at IS NULL AND r.due_at > now()
  ORDER BY r.workspace_owner_id, r.due_at;
$$;
REVOKE ALL ON FUNCTION public.admin_auto_reminder_due() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_auto_reminder_due() TO authenticated;
INSERT INTO public.deploy_migrations_applied(name) VALUES ('20261219030000_auto_reminder_due') ON CONFLICT DO NOTHING;
