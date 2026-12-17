-- The Super Admin changes an account's user type in one server step: the other types of the list are removed, the chosen one added.
CREATE OR REPLACE FUNCTION public.super_admin_set_user_type(_user_id uuid, _type app_role)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT public.has_role(auth.uid(), 'super_admin'::app_role) THEN RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501'; END IF;
  IF _user_id = auth.uid() THEN RAISE EXCEPTION 'cannot_change_own_type'; END IF;
  IF _type NOT IN ('agent', 'developer', 'property_owner', 'property_seeker', 'affiliate', 'super_admin') THEN RAISE EXCEPTION 'unsupported_type'; END IF;
  DELETE FROM public.user_roles
   WHERE user_id = _user_id AND role <> _type
     AND role IN ('agent', 'developer', 'property_owner', 'property_seeker', 'affiliate', 'super_admin');
  INSERT INTO public.user_roles(user_id, role) SELECT _user_id, _type
   WHERE NOT EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = _user_id AND role = _type);
END $$;
REVOKE ALL ON FUNCTION public.super_admin_set_user_type(uuid, app_role) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.super_admin_set_user_type(uuid, app_role) TO authenticated;

INSERT INTO public.deploy_migrations_applied(name) VALUES ('20261217230000_super_admin_set_user_type') ON CONFLICT DO NOTHING;
