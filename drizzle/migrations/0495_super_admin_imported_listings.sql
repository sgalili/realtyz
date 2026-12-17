-- Which listings in an account were imported by us (the Super Admin broker/developer import) and which the user added.
-- An imported account's listings created before the user first signed in came from our import; anything later is the user's own.
CREATE OR REPLACE FUNCTION public.super_admin_imported_listing_counts()
RETURNS TABLE (user_id uuid, imported_count bigint)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
#variable_conflict use_column
BEGIN
  IF NOT public.has_role(auth.uid(), 'super_admin'::app_role) THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
  END IF;
  RETURN QUERY
  SELECT p.id, count(l.id)
    FROM public.profiles p
    LEFT JOIN public.admin_broker_onboarding o ON o.user_id = p.id
    JOIN public.listings l ON coalesce(l.workspace_owner_id, l.user_id) = p.id
   WHERE p.created_by_super_admin
     AND l.created_at < coalesce(o.first_login_at, 'infinity'::timestamptz)
   GROUP BY p.id;
END $$;
REVOKE ALL ON FUNCTION public.super_admin_imported_listing_counts() FROM public, anon;
GRANT EXECUTE ON FUNCTION public.super_admin_imported_listing_counts() TO authenticated;

INSERT INTO public.deploy_migrations_applied(name) VALUES ('20261218030000_super_admin_imported_listings') ON CONFLICT DO NOTHING;
