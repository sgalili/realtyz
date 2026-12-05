CREATE FUNCTION public.admin_broker_contact_enrichment(owner_ids uuid[])
RETURNS TABLE(user_id uuid, profile jsonb, office jsonb, approved_license text, verification jsonb, is_developer boolean, developer jsonb, whatsapp jsonb, no_match_licenses text[], projects bigint, apartments bigint, drafts bigint)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
 WITH o AS (SELECT DISTINCT unnest(owner_ids) AS id)
 SELECT o.id,
  (SELECT jsonb_build_object('full_name',p.full_name,'phone',p.phone,'email',p.email,'avatar_url',p.avatar_url,'city',p.city,'broker_license_number',p.broker_license_number,'locked_broker_name',p.locked_broker_name,'gender',p.gender) FROM public.profiles p WHERE p.id=o.id),
  (SELECT jsonb_build_object('agency_name',w.agency_name,'logo_url',w.logo_url) FROM public.white_label_settings w WHERE w.user_id=o.id LIMIT 1),
  (SELECT a.license_number FROM public.admin_approved_broker_licenses a WHERE a.user_id=o.id LIMIT 1),
  (SELECT jsonb_build_object('license_number',v.license_number,'verified_at',v.verified_at) FROM public.broker_license_verifications v WHERE v.user_id=o.id LIMIT 1),
  EXISTS(SELECT 1 FROM public.user_roles r WHERE r.user_id=o.id AND r.role='developer'),
  (SELECT jsonb_build_object('company_name',d.company_name,'logo_url',d.logo_url,'yad2_total_projects',d.yad2_total_projects) FROM public.developers d WHERE d.workspace_owner_id=o.id LIMIT 1),
  (SELECT jsonb_build_object('whatsapp_phone',c.whatsapp_phone,'whatsapp_link',c.whatsapp_link) FROM public.broker_whatsapp_contacts c WHERE c.broker_id=o.id LIMIT 1),
  ARRAY(SELECT n.license_number FROM public.broker_registry_no_matches n WHERE n.broker_id=o.id),
  coalesce(i.projects,0), coalesce(i.apartments,0), coalesce(i.drafts,0)
 FROM o LEFT JOIN public.imported_account_inventory_counts(owner_ids) i ON i.user_id=o.id
$$;
REVOKE ALL ON FUNCTION public.admin_broker_contact_enrichment(uuid[]) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.admin_broker_contact_enrichment(uuid[]) TO service_role;