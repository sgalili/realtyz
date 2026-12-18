-- Client cards the super admin opens in bulk (to save a user's automatic reply mode) are quiet: no "new lead" alert,
-- no Speed to Lead message, no automations and no matching. They are marked and the insert triggers skip them.
ALTER TABLE public.leads ADD COLUMN IF NOT EXISTS created_by_bulk boolean NOT NULL DEFAULT false;

DO $$
DECLARE t record; def text;
BEGIN
  FOR t IN
    SELECT tg.tgname, pg_get_triggerdef(tg.oid) AS d FROM pg_trigger tg
    WHERE tg.tgrelid = 'public.leads'::regclass AND NOT tg.tgisinternal
      AND tg.tgname IN ('leads_speed_to_lead','automations_on_lead_insert','lead_hot_notify','trg_leads_ai_match_after_insert','trg_leads_wa_avatar_after_write','homely_push_on_lead_insert','fetch_wa_avatar_on_lead_insert')
      AND pg_get_triggerdef(tg.oid) NOT LIKE '%created_by_bulk%'
  LOOP
    IF position(' WHEN (' in t.d) > 0 THEN
      def := regexp_replace(t.d, ' WHEN \((.*)\) EXECUTE ', ' WHEN ((NEW.created_by_bulk IS NOT TRUE) AND (\1)) EXECUTE ');
    ELSE
      def := replace(t.d, ' FOR EACH ROW ', ' FOR EACH ROW WHEN (NEW.created_by_bulk IS NOT TRUE) ');
    END IF;
    EXECUTE format('DROP TRIGGER %I ON public.leads', t.tgname);
    EXECUTE def;
  END LOOP;
END $$;

-- The cards already opened this way before this fix: marked quiet, and the automatic messages they queued are cancelled.
WITH admins AS (SELECT user_id FROM public.user_roles WHERE role = 'super_admin'),
phones AS (
  SELECT DISTINCT CASE WHEN x LIKE '0%' THEN '972'||substr(x,2) ELSE x END AS d
  FROM (SELECT regexp_replace(coalesce(phone,''),'\D','','g') AS x FROM public.profiles) p WHERE length(x) >= 9
),
bulk AS (
  SELECT l.id FROM public.leads l
  WHERE l.assigned_to IN (SELECT user_id FROM admins) AND l.created_at > now() - interval '2 days'
    AND (CASE WHEN regexp_replace(coalesce(l.phone_number,''),'\D','','g') LIKE '0%'
              THEN '972'||substr(regexp_replace(l.phone_number,'\D','','g'),2)
              ELSE regexp_replace(coalesce(l.phone_number,''),'\D','','g') END) IN (SELECT d FROM phones)
)
, marked AS (UPDATE public.leads SET created_by_bulk = true WHERE id IN (SELECT id FROM bulk) RETURNING id)
DELETE FROM public.autopilot_queue q WHERE q.status = 'pending' AND q.lead_id IN (SELECT id FROM marked);

-- Automatic reply mode for many users at once, done on the server in one call: it keeps going when the admin leaves the page.
-- Finds each phone's client card in the caller's CRM by its digits (any saved format), opens the missing ones, and sets the mode.
CREATE OR REPLACE FUNCTION public.admin_bulk_lead_mode(_phones text[], _names text[], _mode text)
RETURNS TABLE(lead_id uuid)
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE me uuid := auth.uid();
BEGIN
  IF NOT public.has_role(me,'super_admin') THEN RAISE EXCEPTION 'not allowed'; END IF;
  IF _mode NOT IN ('off','semi','autopilot') THEN RAISE EXCEPTION 'bad mode'; END IF;
  CREATE TEMP TABLE IF NOT EXISTS _bulk_in(d text PRIMARY KEY, name text) ON COMMIT DROP;
  TRUNCATE _bulk_in;
  INSERT INTO _bulk_in(d, name)
  SELECT DISTINCT ON (d) d, n FROM (
    SELECT CASE WHEN x LIKE '0%' THEN '972'||substr(x,2) ELSE x END AS d, n
    FROM (SELECT regexp_replace(coalesce(p,''),'\D','','g') AS x, nullif(btrim(coalesce(n,'')),'') AS n
          FROM unnest(_phones, _names) AS t(p,n)) s
  ) z WHERE length(d) >= 11;
  CREATE TEMP TABLE IF NOT EXISTS _bulk_found(d text PRIMARY KEY, id uuid) ON COMMIT DROP;
  TRUNCATE _bulk_found;
  INSERT INTO _bulk_found(d, id)
  SELECT DISTINCT ON (d) d, id FROM (
    SELECT l.id, CASE WHEN x LIKE '0%' THEN '972'||substr(x,2) ELSE x END AS d
    FROM (SELECT id, regexp_replace(phone_number,'\D','','g') AS x FROM public.leads WHERE assigned_to = me AND phone_number IS NOT NULL) l
  ) z WHERE d IN (SELECT d FROM _bulk_in) ORDER BY d, id;
  INSERT INTO public.leads(full_name, phone_number, workspace_owner_id, assigned_to, status, lead_stage, created_by_bulk)
  SELECT coalesce(i.name,'משתמש'), '0'||substr(i.d,4), me, me, 'new', 'new', true
  FROM _bulk_in i WHERE NOT EXISTS (SELECT 1 FROM _bulk_found f WHERE f.d = i.d)
  ON CONFLICT DO NOTHING;
  INSERT INTO _bulk_found(d, id)
  SELECT DISTINCT ON (d) d, id FROM (
    SELECT l.id, CASE WHEN x LIKE '0%' THEN '972'||substr(x,2) ELSE x END AS d
    FROM (SELECT id, regexp_replace(phone_number,'\D','','g') AS x FROM public.leads WHERE assigned_to = me AND phone_number IS NOT NULL) l
  ) z WHERE d IN (SELECT d FROM _bulk_in) ORDER BY d, id
  ON CONFLICT (d) DO NOTHING;
  UPDATE public.leads SET rita_mode = _mode, ai_autopilot = (_mode = 'autopilot') WHERE id IN (SELECT id FROM _bulk_found);
  RETURN QUERY SELECT id FROM _bulk_found;
END $$;
REVOKE ALL ON FUNCTION public.admin_bulk_lead_mode(text[], text[], text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_bulk_lead_mode(text[], text[], text) TO authenticated;
INSERT INTO public.deploy_migrations_applied(name) VALUES ('20261219050000_admin_bulk_lead_mode') ON CONFLICT DO NOTHING;
