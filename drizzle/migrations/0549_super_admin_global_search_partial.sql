-- Super Admin global search: a part of a phone (3 digits or more) also finds it, and each hit
-- carries the contact's kind (seller, buyer...) and profile photo.
DROP FUNCTION IF EXISTS public.super_admin_global_search(text);
CREATE FUNCTION public.super_admin_global_search(_q text)
RETURNS TABLE (source text, id text, name text, phone text, email text, extra text, owner_id uuid, owner_name text, photo text)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
#variable_conflict use_column
DECLARE
  words text[];
  digits text := regexp_replace(coalesce(_q, ''), '\D', '', 'g');
BEGIN
  IF NOT public.has_role(auth.uid(), 'super_admin'::app_role) THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
  END IF;
  IF digits LIKE '972%' THEN digits := '0' || substr(digits, 4); END IF;
  IF length(digits) < 3 THEN digits := NULL; ELSE digits := coalesce(nullif(ltrim(digits, '0'), ''), digits); END IF;
  words := array_remove(regexp_split_to_array(lower(trim(replace(replace(replace(coalesce(_q, ''), '"', ''), '''', ''), 'וו', 'ו'))), '\s+'), '');
  IF digits IS NULL AND (coalesce(array_length(words, 1), 0) = 0 OR length(array_to_string(words, '')) < 2) THEN RETURN; END IF;

  RETURN QUERY
  WITH hits AS (
    (SELECT 'crm'::text AS source, c.id::text, c.full_name AS name, c.phone, c.email, c.profile_type AS extra, c.workspace_owner_id AS owner_id, c.profile_picture_url AS photo
       FROM public.crm_profiles c
      WHERE (digits IS NOT NULL AND regexp_replace(coalesce(c.phone, ''), '\D', '', 'g') LIKE '%' || digits || '%')
         OR (words <> '{}' AND (SELECT bool_and(replace(lower(c.full_name), 'וו', 'ו') LIKE '%' || w || '%') FROM unnest(words) w))
      LIMIT 40)
    UNION ALL
    (SELECT 'lead', l.id::text, l.full_name, l.phone_number, l.email, coalesce(l.preferences->>'lead_kind', l.agency_name), l.workspace_owner_id, l.profile_picture_url
       FROM public.leads l
      WHERE (digits IS NOT NULL AND regexp_replace(coalesce(l.phone_number, ''), '\D', '', 'g') LIKE '%' || digits || '%')
         OR (words <> '{}' AND (SELECT bool_and(replace(lower(l.full_name), 'וו', 'ו') LIKE '%' || w || '%') FROM unnest(words) w))
      LIMIT 40)
    UNION ALL
    (SELECT 'marketing', m.id::text, coalesce(nullif(m.contact_name, ''), m.name), m.contact_phone, NULL, m.name, m.owner_user_id, NULL::text
       FROM public.marketing_companies m
      WHERE NOT m.is_demo AND ((digits IS NOT NULL AND regexp_replace(coalesce(m.contact_phone, ''), '\D', '', 'g') LIKE '%' || digits || '%')
         OR (words <> '{}' AND (SELECT bool_and(replace(lower(coalesce(m.contact_name, '') || ' ' || m.name), 'וו', 'ו') LIKE '%' || w || '%') FROM unnest(words) w)))
      LIMIT 20)
    UNION ALL
    (SELECT 'developer', d.id::text, coalesce(nullif(d.contact_name, ''), d.company_name), coalesce(d.contact_phone, d.phone), NULL, d.company_name, d.workspace_owner_id, d.logo_url
       FROM public.developers d
      WHERE (digits IS NOT NULL AND regexp_replace(coalesce(d.contact_phone, '') || ' ' || coalesce(d.phone, ''), '\D', '', 'g') LIKE '%' || digits || '%')
         OR (words <> '{}' AND (SELECT bool_and(replace(lower(coalesce(d.contact_name, '') || ' ' || d.company_name), 'וו', 'ו') LIKE '%' || w || '%') FROM unnest(words) w))
      LIMIT 20)
    UNION ALL
    (SELECT 'partner', b.id::text, b.full_name, b.phone, b.email, b.agency, b.user_id, NULL::text
       FROM public.partner_brokers b
      WHERE (digits IS NOT NULL AND regexp_replace(coalesce(b.phone, ''), '\D', '', 'g') LIKE '%' || digits || '%')
         OR (words <> '{}' AND (SELECT bool_and(replace(lower(b.full_name), 'וו', 'ו') LIKE '%' || w || '%') FROM unnest(words) w))
      LIMIT 20)
    UNION ALL
    (SELECT 'registry', r.license_number, r.holder_name, NULL, NULL, r.registry_city, NULL::uuid, NULL::text
       FROM public.official_brokers_registry r
      WHERE words <> '{}' AND (SELECT bool_and(replace(lower(r.holder_name || ' ' || coalesce(r.display_name, '')), 'וו', 'ו') LIKE '%' || w || '%') FROM unnest(words) w)
      LIMIT 20)
  )
  SELECT h.source, h.id, h.name, h.phone, h.email, h.extra, h.owner_id, p.full_name, h.photo
    FROM hits h LEFT JOIN public.profiles p ON p.id = h.owner_id;
END $$;
REVOKE ALL ON FUNCTION public.super_admin_global_search(text) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.super_admin_global_search(text) TO authenticated;

INSERT INTO public.deploy_migrations_applied(name) VALUES ('20261219130000_super_admin_global_search_partial') ON CONFLICT DO NOTHING;
