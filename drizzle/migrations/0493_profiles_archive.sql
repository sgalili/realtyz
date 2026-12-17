-- The Super Admin can archive accounts: they leave the users lists (and stay reachable under "ארכיון") without being deleted.
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS archived_at timestamptz;

CREATE OR REPLACE FUNCTION public.super_admin_set_archived(_user_ids uuid[], _archived boolean)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE n integer;
BEGIN
  IF NOT public.has_role(auth.uid(), 'super_admin'::app_role) THEN RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501'; END IF;
  UPDATE public.profiles p SET archived_at = CASE WHEN _archived THEN now() ELSE NULL END
   WHERE p.id = ANY(_user_ids) AND p.id <> auth.uid()
     AND NOT EXISTS (SELECT 1 FROM public.user_roles r WHERE r.user_id = p.id AND r.role = 'super_admin');
  GET DIAGNOSTICS n = ROW_COUNT;
  RETURN n;
END $$;
REVOKE ALL ON FUNCTION public.super_admin_set_archived(uuid[], boolean) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.super_admin_set_archived(uuid[], boolean) TO authenticated;

INSERT INTO public.deploy_migrations_applied(name) VALUES ('20261218010000_profiles_archive') ON CONFLICT DO NOTHING;
