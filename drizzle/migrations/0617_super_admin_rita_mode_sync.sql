-- Rita's mode is one shared state for every Super Admin: a contact's mode and the main Rita button look the same from any Super Admin account.

-- 1. A contact's mode, changed by one Super Admin, reaches the same phone in every other Super Admin's CRM.
CREATE OR REPLACE FUNCTION public.sync_super_admin_lead_rita_mode()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE k text := right(regexp_replace(coalesce(NEW.phone_number,''),'\D','','g'),9);
BEGIN
  IF pg_trigger_depth() > 1 OR length(k) < 9 OR NEW.assigned_to IS NULL THEN RETURN NEW; END IF;
  IF NOT public.has_role(NEW.assigned_to,'super_admin') THEN RETURN NEW; END IF;
  UPDATE public.leads l SET rita_mode = NEW.rita_mode, ai_autopilot = NEW.ai_autopilot
   WHERE l.id <> NEW.id
     AND l.assigned_to IN (SELECT user_id FROM public.user_roles WHERE role='super_admin')
     AND right(regexp_replace(coalesce(l.phone_number,''),'\D','','g'),9) = k
     AND (l.rita_mode IS DISTINCT FROM NEW.rita_mode OR l.ai_autopilot IS DISTINCT FROM NEW.ai_autopilot);
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS trg_sync_super_admin_lead_rita_mode ON public.leads;
CREATE TRIGGER trg_sync_super_admin_lead_rita_mode AFTER INSERT OR UPDATE OF rita_mode, ai_autopilot ON public.leads
  FOR EACH ROW EXECUTE FUNCTION public.sync_super_admin_lead_rita_mode();

-- 2. The main Rita button (mode, per client kind modes, sending identities, screening questions) is the same for every Super Admin.
CREATE OR REPLACE FUNCTION public.sync_super_admin_rita_settings()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE shared jsonb;
BEGIN
  IF pg_trigger_depth() > 1 OR NOT public.has_role(NEW.user_id,'super_admin') THEN RETURN NEW; END IF;
  shared := jsonb_strip_nulls(jsonb_build_object(
    'rita_client_kind_modes', NEW.extra->'rita_client_kind_modes',
    'rita_identities', NEW.extra->'rita_identities',
    'rita_screening_questions', NEW.extra->'rita_screening_questions'));
  UPDATE public.platform_settings p
     SET rita_mode = NEW.rita_mode, enable_ai_autopilot = NEW.enable_ai_autopilot, extra = coalesce(p.extra,'{}'::jsonb) || shared
   WHERE p.user_id <> NEW.user_id
     AND p.user_id IN (SELECT user_id FROM public.user_roles WHERE role='super_admin');
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS trg_sync_super_admin_rita_settings ON public.platform_settings;
CREATE TRIGGER trg_sync_super_admin_rita_settings AFTER INSERT OR UPDATE OF rita_mode, enable_ai_autopilot, extra ON public.platform_settings
  FOR EACH ROW EXECUTE FUNCTION public.sync_super_admin_rita_settings();

-- 3. A Super Admin sees a contact's mode even when the card was opened from another Super Admin's CRM.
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
        WHERE l.assigned_to IN (SELECT user_id FROM public.user_roles WHERE role='super_admin')
          AND regexp_replace(coalesce(l.phone_number,''),'\D','','g') IN (SELECT k FROM keys)) l
  WHERE public.has_role(auth.uid(),'super_admin')
  ORDER BY CASE WHEN dd LIKE '0%' THEN '972'||substr(dd,2) ELSE dd END, (l.assigned_to = auth.uid()) DESC, (l.rita_mode IS NULL), l.created_at DESC, l.id;
$$;
REVOKE ALL ON FUNCTION public.admin_leads_by_digits(text[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_leads_by_digits(text[]) TO authenticated;

-- 4. One time alignment: where Super Admins disagree on a contact, automatic replies (the stronger choice) win.
UPDATE public.leads l SET rita_mode = w.rita_mode, ai_autopilot = w.ai_autopilot
FROM (
  SELECT DISTINCT ON (right(regexp_replace(coalesce(phone_number,''),'\D','','g'),9))
         right(regexp_replace(coalesce(phone_number,''),'\D','','g'),9) AS k, rita_mode, ai_autopilot
  FROM public.leads
  WHERE assigned_to IN (SELECT user_id FROM public.user_roles WHERE role='super_admin') AND rita_mode IS NOT NULL
    AND length(right(regexp_replace(coalesce(phone_number,''),'\D','','g'),9)) = 9
  ORDER BY right(regexp_replace(coalesce(phone_number,''),'\D','','g'),9), (rita_mode = 'autopilot') DESC, created_at DESC
) w
WHERE l.assigned_to IN (SELECT user_id FROM public.user_roles WHERE role='super_admin')
  AND right(regexp_replace(coalesce(l.phone_number,''),'\D','','g'),9) = w.k
  AND (l.rita_mode IS DISTINCT FROM w.rita_mode OR l.ai_autopilot IS DISTINCT FROM w.ai_autopilot);

UPDATE public.platform_settings p SET updated_at = now()
WHERE p.user_id = (SELECT user_id FROM public.platform_settings
                   WHERE user_id IN (SELECT user_id FROM public.user_roles WHERE role='super_admin')
                   ORDER BY updated_at DESC NULLS LAST LIMIT 1);
UPDATE public.platform_settings p SET rita_mode = p.rita_mode
WHERE p.user_id = (SELECT user_id FROM public.platform_settings
                   WHERE user_id IN (SELECT user_id FROM public.user_roles WHERE role='super_admin')
                   ORDER BY updated_at DESC NULLS LAST LIMIT 1);

NOTIFY pgrst, 'reload schema';
INSERT INTO public.deploy_migrations_applied(name) VALUES ('20261222300000_super_admin_rita_mode_sync') ON CONFLICT DO NOTHING;
