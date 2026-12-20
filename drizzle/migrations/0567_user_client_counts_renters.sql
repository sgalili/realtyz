-- Super Admin users page: the clients counter (person icon) counts buyers and renters together.
-- Listings stay a separate count (the house icon); sellers and landlords are not counted here.
CREATE OR REPLACE FUNCTION public.super_admin_user_client_counts()
RETURNS TABLE (user_id uuid, listings_count bigint, buyers_count bigint)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
#variable_conflict use_column
BEGIN
  IF NOT public.has_role(auth.uid(), 'super_admin'::app_role) THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
  END IF;
  RETURN QUERY
  WITH l AS (
    SELECT coalesce(workspace_owner_id, user_id) AS uid, count(*) AS n
    FROM public.listings GROUP BY 1
  ), b AS (
    SELECT workspace_owner_id AS uid, count(*) AS n
    FROM public.leads WHERE lead_category IN ('buyer', 'renter') AND coalesce(is_demo, false) = false GROUP BY 1
  )
  SELECT p.id, coalesce(l.n, 0), coalesce(b.n, 0)
  FROM public.profiles p LEFT JOIN l ON l.uid = p.id LEFT JOIN b ON b.uid = p.id;
END $$;
REVOKE ALL ON FUNCTION public.super_admin_user_client_counts() FROM public, anon;
GRANT EXECUTE ON FUNCTION public.super_admin_user_client_counts() TO authenticated;

INSERT INTO public.deploy_migrations_applied(name) VALUES ('20261220100000_user_client_counts_renters') ON CONFLICT DO NOTHING;
