CREATE INDEX IF NOT EXISTS listings_unpublished_workspace_idx ON public.listings(workspace_owner_id) WHERE is_published = false;
CREATE OR REPLACE FUNCTION public.imported_account_inventory_counts(owner_ids uuid[])
 RETURNS TABLE(user_id uuid, projects bigint, apartments bigint, drafts bigint)
 LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
 WITH o AS (SELECT DISTINCT unnest(owner_ids) AS id),
 p AS (SELECT d.workspace_owner_id AS id, count(*) AS projects,
   sum(CASE WHEN jsonb_typeof(dp.apartments)='array' THEN jsonb_array_length(dp.apartments) ELSE 0 END) AS apartments
   FROM public.developers d JOIN public.developer_projects dp ON dp.developer_id=d.id
   WHERE d.workspace_owner_id IN (SELECT id FROM o) GROUP BY 1),
 l AS (SELECT workspace_owner_id AS id, count(*) AS drafts FROM public.listings
   WHERE is_published=false AND workspace_owner_id IN (SELECT id FROM o) GROUP BY 1)
 SELECT o.id, coalesce(p.projects,0)::bigint, coalesce(p.apartments,0)::bigint, coalesce(l.drafts,0)::bigint
 FROM o LEFT JOIN p ON p.id=o.id LEFT JOIN l ON l.id=o.id;
$function$;