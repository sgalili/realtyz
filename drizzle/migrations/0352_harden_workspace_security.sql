CREATE OR REPLACE FUNCTION public.guard_active_workspace_pointer()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF auth.uid() IS NULL THEN RETURN NEW; END IF;
  IF NEW.active_workspace_owner_id IS NULL
     OR NEW.active_workspace_owner_id = NEW.id
     OR NEW.active_workspace_owner_id IS NOT DISTINCT FROM OLD.active_workspace_owner_id THEN
    RETURN NEW;
  END IF;
  IF EXISTS (SELECT 1 FROM public.workspace_memberships wm
             WHERE wm.user_id = NEW.id AND wm.workspace_owner_id = NEW.active_workspace_owner_id)
     OR public.has_role(NEW.id, 'super_admin') THEN
    RETURN NEW;
  END IF;
  RAISE EXCEPTION 'workspace_access_denied' USING ERRCODE = '42501';
END $$;

DROP TRIGGER IF EXISTS guard_active_workspace_pointer ON public.profiles;
CREATE TRIGGER guard_active_workspace_pointer
BEFORE UPDATE OF active_workspace_owner_id ON public.profiles
FOR EACH ROW EXECUTE FUNCTION public.guard_active_workspace_pointer();

CREATE OR REPLACE FUNCTION public.guard_listing_promotion_flags()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE uid uuid := auth.uid();
BEGIN
  IF uid IS NULL THEN RETURN NEW; END IF;
  IF NEW.is_featured IS NOT DISTINCT FROM OLD.is_featured
     AND NEW.is_promoted IS NOT DISTINCT FROM OLD.is_promoted THEN
    RETURN NEW;
  END IF;
  IF OLD.workspace_owner_id = uid
     OR public.has_role(uid, 'super_admin')
     OR ((public.has_role(uid, 'admin') OR public.has_role(uid, 'managing_broker'))
         AND public.ws_current_access(OLD.workspace_owner_id)) THEN
    RETURN NEW;
  END IF;
  RAISE EXCEPTION 'listing_promotion_forbidden' USING ERRCODE = '42501';
END $$;

DROP TRIGGER IF EXISTS guard_listing_promotion_flags ON public.listings;
CREATE TRIGGER guard_listing_promotion_flags
BEFORE UPDATE OF is_featured, is_promoted ON public.listings
FOR EACH ROW EXECUTE FUNCTION public.guard_listing_promotion_flags();

DROP POLICY IF EXISTS social_connections_select_ws ON public.social_connections;
CREATE POLICY social_connections_select_ws ON public.social_connections
FOR SELECT TO authenticated
USING (
  (workspace_owner_id IS NULL AND created_by = (select auth.uid()))
  OR (public.ws_current_access(workspace_owner_id) AND (
        workspace_owner_id = (select auth.uid())
        OR created_by = (select auth.uid())
        OR (select public.has_role((select auth.uid()), 'admin'))
        OR (select public.has_role((select auth.uid()), 'managing_broker'))
        OR (select public.has_role((select auth.uid()), 'super_admin'))
  ))
);

CREATE OR REPLACE FUNCTION public.execute_readonly_query(query_text text)
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path TO 'public' AS $function$
DECLARE
  result jsonb;
  q text := trim(query_text);
BEGIN
  IF upper(q) NOT LIKE 'SELECT%' THEN
    RAISE EXCEPTION 'Only SELECT queries are allowed';
  END IF;
  q := regexp_replace(q, ';\s*$', '');
  IF q ~* ';' THEN
    RAISE EXCEPTION 'Multiple statements are not allowed';
  END IF;
  IF q ~* '\m(insert|update|delete|drop|alter|create|truncate|grant|revoke|execute|copy|vacuum|pg_read_file|pg_ls_dir|dblink|set_config)\M' THEN
    RAISE EXCEPTION 'Query contains forbidden keywords';
  END IF;
  IF q ~* '\m(auth|vault|storage|pg_catalog|information_schema|supabase_functions)\s*\.' THEN
    RAISE EXCEPTION 'Schema not allowed';
  END IF;
  EXECUTE 'SELECT jsonb_agg(row_to_json(t)) FROM (' || q || ') t' INTO result;
  RETURN COALESCE(result, '[]'::jsonb);
END;
$function$;

REVOKE EXECUTE ON FUNCTION public.execute_readonly_query(text) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.execute_readonly_query(text) TO authenticated, service_role;