CREATE OR REPLACE FUNCTION public.broker_contact_discovery_preflight() RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public AS $$
DECLARE result jsonb;
BEGIN
  IF auth.uid() IS NULL OR NOT public.has_role(auth.uid(),'super_admin') THEN RAISE EXCEPTION 'forbidden' USING ERRCODE='42501'; END IF;
  WITH candidates AS (
    SELECT a.user_id, p.full_name, p.phone
    FROM public.admin_broker_onboarding a JOIN public.profiles p ON p.id=a.user_id
    WHERE a.import_source IS NOT NULL
      AND NOT EXISTS(SELECT 1 FROM public.demo_view_accounts d WHERE d.user_id=a.user_id)
      AND NOT EXISTS(SELECT 1 FROM public.user_roles r WHERE r.user_id=a.user_id AND r.role IN ('developer','marketing_company'))
      AND (a.imported_license_number IS NOT NULL OR EXISTS(SELECT 1 FROM public.user_roles r WHERE r.user_id=a.user_id AND r.role IN ('agent','lead_agent','managing_broker','junior_agent')))
      AND NOT EXISTS(SELECT 1 FROM public.broker_whatsapp_contacts c WHERE c.broker_id=a.user_id AND c.whatsapp_phone ~ '^9725[0-9]{8}$')
  ), facts AS (
    SELECT c.*, l.id AS listing_id, l.source_url,
      j.status AS discovery_status, j.source_url AS discovery_source, j.updated_at AS discovery_at,
      s.status AS inquiry_status, s.source_url AS inquiry_source, s.last_error AS inquiry_error,
      s.target_phone AS inquiry_target, s.prefilled_message AS inquiry_text, s.updated_at AS inquiry_at
    FROM candidates c
    LEFT JOIN LATERAL(SELECT id,source_url FROM public.listings WHERE workspace_owner_id=c.user_id AND user_id=c.user_id AND source='yad2' AND source_url ~ '^https://www\.yad2\.co\.il/realestate/item/[a-zA-Z0-9]+(\?.*)?$' ORDER BY created_at DESC,id LIMIT 1) l ON true
    LEFT JOIN LATERAL(SELECT status,source_url,updated_at FROM public.broker_whatsapp_jobs WHERE broker_id=c.user_id AND workspace_owner_id=c.user_id ORDER BY created_at DESC,id LIMIT 1) j ON true
    LEFT JOIN LATERAL(SELECT status,source_url,last_error,target_phone,prefilled_message,updated_at FROM public.broker_wa_scanner_jobs WHERE broker_id=c.user_id AND workspace_owner_id=c.user_id ORDER BY created_at DESC,id LIMIT 1) s ON true
  ) SELECT jsonb_build_object('checked_at',statement_timestamp(),'rows',coalesce(jsonb_agg(to_jsonb(f) ORDER BY f.full_name,f.user_id),'[]'::jsonb)) INTO result FROM facts f;
  RETURN result;
END;
$$;
REVOKE ALL ON FUNCTION public.broker_contact_discovery_preflight() FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.broker_contact_discovery_preflight() TO authenticated;
COMMENT ON FUNCTION public.broker_contact_discovery_preflight() IS 'Read-only Super Admin preflight. No provider calls, queue writes, contact updates or consent grants.';