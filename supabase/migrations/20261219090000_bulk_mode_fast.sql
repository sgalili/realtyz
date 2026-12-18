-- Bulk automatic reply mode, faster and complete: every client card with the same phone digits gets the mode
-- (duplicates included), rows already in that mode are not touched again, and the identity is saved for all of them.
CREATE INDEX IF NOT EXISTS leads_assigned_digits_idx ON public.leads (assigned_to, (regexp_replace(coalesce(phone_number,''),'\D','','g')));

CREATE OR REPLACE FUNCTION public.admin_bulk_lead_mode(_phones text[], _names text[], _mode text, _identity text, _settings_owner uuid)
RETURNS TABLE(lead_id uuid)
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE me uuid := auth.uid(); owner uuid := coalesce(_settings_owner, auth.uid()); ids uuid[];
BEGIN
  IF NOT public.has_role(me,'super_admin') THEN RAISE EXCEPTION 'not allowed'; END IF;
  IF _mode NOT IN ('off','semi','autopilot') THEN RAISE EXCEPTION 'bad mode'; END IF;
  CREATE TEMP TABLE IF NOT EXISTS _bulk_in(d text PRIMARY KEY, name text) ON COMMIT DROP;
  TRUNCATE _bulk_in;
  INSERT INTO _bulk_in(d, name)
  SELECT DISTINCT ON (d) d, n FROM (
    SELECT CASE WHEN x LIKE '0%' THEN '972'||substr(x,2) ELSE x END AS d, n
    FROM (SELECT regexp_replace(coalesce(p,''),'\D','','g') AS x, nullif(btrim(coalesce(n,'')),'') AS n FROM unnest(_phones, _names) AS t(p,n)) s
  ) z WHERE length(d) >= 11;
  -- Every local and international spelling of each number, to hit the index.
  CREATE TEMP TABLE IF NOT EXISTS _bulk_keys(k text PRIMARY KEY, d text) ON COMMIT DROP;
  TRUNCATE _bulk_keys;
  INSERT INTO _bulk_keys(k, d) SELECT d, d FROM _bulk_in UNION SELECT '0'||substr(d,4), d FROM _bulk_in ON CONFLICT DO NOTHING;
  -- A client card only for numbers that have none yet.
  INSERT INTO public.leads(full_name, phone_number, workspace_owner_id, assigned_to, status, lead_stage, created_by_bulk, rita_mode, ai_autopilot)
  SELECT coalesce(i.name,'משתמש'), '0'||substr(i.d,4), me, me, 'new', 'new', true, _mode, _mode = 'autopilot'
  FROM _bulk_in i
  WHERE NOT EXISTS (SELECT 1 FROM public.leads l JOIN _bulk_keys k ON k.d = i.d
                    WHERE l.assigned_to = me AND regexp_replace(coalesce(l.phone_number,''),'\D','','g') = k.k)
  ON CONFLICT DO NOTHING;
  SELECT array_agg(l.id) INTO ids FROM public.leads l JOIN _bulk_keys k ON regexp_replace(coalesce(l.phone_number,''),'\D','','g') = k.k
  WHERE l.assigned_to = me;
  UPDATE public.leads SET rita_mode = _mode, ai_autopilot = (_mode = 'autopilot')
  WHERE id = ANY(coalesce(ids,'{}')) AND (rita_mode IS DISTINCT FROM _mode OR ai_autopilot IS DISTINCT FROM (_mode = 'autopilot'));
  IF _mode <> 'off' AND _identity IN ('self','rita') AND coalesce(array_length(ids,1),0) > 0 THEN
    INSERT INTO public.platform_settings(user_id, extra)
    VALUES (owner, jsonb_build_object('rita_identities', (SELECT jsonb_object_agg('lead:'||i, _identity) FROM unnest(ids) i)))
    ON CONFLICT (user_id) DO UPDATE SET extra = coalesce(public.platform_settings.extra,'{}'::jsonb)
      || jsonb_build_object('rita_identities',
           coalesce(public.platform_settings.extra->'rita_identities','{}'::jsonb)
           || (SELECT jsonb_object_agg('lead:'||i, _identity) FROM unnest(ids) i));
  END IF;
  RETURN QUERY SELECT unnest(coalesce(ids, '{}'::uuid[]));
END $$;
REVOKE ALL ON FUNCTION public.admin_bulk_lead_mode(text[], text[], text, text, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_bulk_lead_mode(text[], text[], text, text, uuid) TO authenticated;

-- The client cards behind the user cards, found by phone digits whatever way the number was typed.
-- With duplicates, the one with an explicit mode and the newest change wins.
CREATE OR REPLACE FUNCTION public.admin_leads_by_digits(_digits text[])
RETURNS TABLE(id uuid, full_name text, phone_number text, rita_mode text, ai_autopilot boolean, gender text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
  WITH keys AS (
    SELECT DISTINCT k FROM (
      SELECT CASE WHEN x LIKE '0%' THEN '972'||substr(x,2) ELSE x END AS d FROM (SELECT regexp_replace(coalesce(v,''),'\D','','g') AS x FROM unnest(_digits) v) s
    ) z, LATERAL (VALUES (d), ('0'||substr(d,4))) AS t(k) WHERE length(d) >= 11
  )
  SELECT DISTINCT ON (CASE WHEN dd LIKE '0%' THEN '972'||substr(dd,2) ELSE dd END)
         l.id, l.full_name, l.phone_number, l.rita_mode, l.ai_autopilot, l.gender::text
  FROM (SELECT l.*, regexp_replace(coalesce(l.phone_number,''),'\D','','g') AS dd FROM public.leads l
        WHERE l.assigned_to = auth.uid() AND regexp_replace(coalesce(l.phone_number,''),'\D','','g') IN (SELECT k FROM keys)) l
  WHERE public.has_role(auth.uid(),'super_admin')
  ORDER BY CASE WHEN dd LIKE '0%' THEN '972'||substr(dd,2) ELSE dd END, (l.rita_mode IS NULL), (l.rita_mode = 'autopilot') DESC, l.id;
$$;
REVOKE ALL ON FUNCTION public.admin_leads_by_digits(text[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_leads_by_digits(text[]) TO authenticated;
INSERT INTO public.deploy_migrations_applied(name) VALUES ('20261219090000_bulk_mode_fast') ON CONFLICT DO NOTHING;
