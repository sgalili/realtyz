-- One time, at the super admin's request: every platform user gets automatic reply in Rita's name in the CRM of the
-- super admin who ran the bulk change. Every client card with the same phone digits is set (duplicates included),
-- a card is created where none exists (without new lead alerts or greetings), and "בשם ריטה" is saved for each card.
DO $$
DECLARE sa uuid; ids uuid[];
BEGIN
  FOR sa IN SELECT DISTINCT l.assigned_to FROM public.leads l
            WHERE l.created_by_bulk IS TRUE AND l.assigned_to IS NOT NULL AND public.has_role(l.assigned_to, 'super_admin')
  LOOP
    CREATE TEMP TABLE IF NOT EXISTS _all_users(d text PRIMARY KEY, name text) ON COMMIT DROP;
    TRUNCATE _all_users;
    INSERT INTO _all_users(d, name)
    SELECT DISTINCT ON (d) d, name FROM (
      SELECT CASE WHEN x LIKE '0%' THEN '972'||substr(x,2) ELSE x END AS d, nullif(btrim(coalesce(p.full_name,'')),'') AS name
      FROM (SELECT id, full_name, regexp_replace(coalesce(phone,''),'\D','','g') AS x FROM public.profiles) p
      WHERE p.id <> sa AND NOT public.has_role(p.id, 'super_admin')
    ) z WHERE length(d) >= 11 AND d LIKE '972%';

    INSERT INTO public.leads(full_name, phone_number, workspace_owner_id, assigned_to, status, lead_stage, created_by_bulk, rita_mode, ai_autopilot)
    SELECT coalesce(u.name,'משתמש'), '0'||substr(u.d,4), sa, sa, 'new', 'new', true, 'autopilot', true
    FROM _all_users u
    WHERE NOT EXISTS (SELECT 1 FROM public.leads l WHERE l.assigned_to = sa
                      AND regexp_replace(coalesce(l.phone_number,''),'\D','','g') IN (u.d, '0'||substr(u.d,4)))
    ON CONFLICT DO NOTHING;

    SELECT array_agg(l.id) INTO ids FROM public.leads l
    WHERE l.assigned_to = sa AND (
      CASE WHEN regexp_replace(coalesce(l.phone_number,''),'\D','','g') LIKE '0%'
           THEN '972'||substr(regexp_replace(coalesce(l.phone_number,''),'\D','','g'),2)
           ELSE regexp_replace(coalesce(l.phone_number,''),'\D','','g') END) IN (SELECT d FROM _all_users);

    UPDATE public.leads SET rita_mode = 'autopilot', ai_autopilot = true
    WHERE id = ANY(coalesce(ids,'{}')) AND (rita_mode IS DISTINCT FROM 'autopilot' OR ai_autopilot IS DISTINCT FROM true);

    IF coalesce(array_length(ids,1),0) > 0 THEN
      INSERT INTO public.platform_settings(user_id, extra)
      VALUES (sa, jsonb_build_object('rita_identities', (SELECT jsonb_object_agg('lead:'||i, 'rita') FROM unnest(ids) i)))
      ON CONFLICT (user_id) DO UPDATE SET extra = coalesce(public.platform_settings.extra,'{}'::jsonb)
        || jsonb_build_object('rita_identities',
             coalesce(public.platform_settings.extra->'rita_identities','{}'::jsonb)
             || (SELECT jsonb_object_agg('lead:'||i, 'rita') FROM unnest(ids) i));
    END IF;
    DROP TABLE IF EXISTS _all_users;
  END LOOP;
END $$;
INSERT INTO public.deploy_migrations_applied(name) VALUES ('20261219100000_all_users_rita_autopilot') ON CONFLICT DO NOTHING;
