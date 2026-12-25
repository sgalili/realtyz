-- Daily scan for matching properties: per client (buyer or renter), twice a day (08:00 and 20:00 Israel time),
-- charged once a day from the price list (action_pricing 'daily_buyer_scan', editable by Super Admin).
INSERT INTO public.action_pricing(action_key, label_he, unit_he, price_agorot, sort_order)
SELECT 'daily_buyer_scan', 'סריקה יומית לאיתור נכסים מותאמים (פעמיים ביום)', 'לקוח ליום', 50,
  coalesce((SELECT max(sort_order) FROM public.action_pricing), 0) + 1
WHERE NOT EXISTS (SELECT 1 FROM public.action_pricing WHERE action_key = 'daily_buyer_scan');

CREATE TABLE IF NOT EXISTS public.lead_daily_scans (
  lead_id uuid PRIMARY KEY REFERENCES public.leads(id) ON DELETE CASCADE,
  workspace_owner_id uuid NOT NULL,
  kind text NOT NULL CHECK (kind IN ('buyer', 'renter')),
  enabled boolean NOT NULL DEFAULT true,
  paused_reason text,
  created_by uuid DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  last_charged_day date,
  last_run_at timestamptz
);
CREATE INDEX IF NOT EXISTS lead_daily_scans_due_idx ON public.lead_daily_scans (enabled, last_run_at);
ALTER TABLE public.lead_daily_scans ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS lead_daily_scans_member_select ON public.lead_daily_scans;
CREATE POLICY lead_daily_scans_member_select ON public.lead_daily_scans FOR SELECT TO authenticated
  USING (public.is_workspace_member(workspace_owner_id));
DROP POLICY IF EXISTS lead_daily_scans_member_insert ON public.lead_daily_scans;
CREATE POLICY lead_daily_scans_member_insert ON public.lead_daily_scans FOR INSERT TO authenticated
  WITH CHECK (public.is_workspace_member(workspace_owner_id)
    AND EXISTS (SELECT 1 FROM public.leads l WHERE l.id = lead_id AND l.workspace_owner_id = lead_daily_scans.workspace_owner_id));
DROP POLICY IF EXISTS lead_daily_scans_member_update ON public.lead_daily_scans;
CREATE POLICY lead_daily_scans_member_update ON public.lead_daily_scans FOR UPDATE TO authenticated
  USING (public.is_workspace_member(workspace_owner_id)) WITH CHECK (public.is_workspace_member(workspace_owner_id));
DROP POLICY IF EXISTS lead_daily_scans_member_delete ON public.lead_daily_scans;
CREATE POLICY lead_daily_scans_member_delete ON public.lead_daily_scans FOR DELETE TO authenticated
  USING (public.is_workspace_member(workspace_owner_id));
-- Members switch a scan on or off; the charge and run columns belong to the server.
REVOKE UPDATE ON public.lead_daily_scans FROM authenticated;
GRANT SELECT, INSERT, DELETE ON public.lead_daily_scans TO authenticated;
GRANT UPDATE (enabled, paused_reason, updated_at) ON public.lead_daily_scans TO authenticated;

-- Claims the scans due in this run (each client at most once per 11 hours) and charges the day's price once.
-- A workspace without enough credits is paused (paused_reason 'no_credits') instead of going negative.
CREATE OR REPLACE FUNCTION public.claim_daily_buyer_scans(_limit integer DEFAULT 10)
RETURNS TABLE(lead_id uuid, workspace_owner_id uuid, kind text)
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE r public.lead_daily_scans%ROWTYPE; _today date := (now() AT TIME ZONE 'Asia/Jerusalem')::date; _p numeric; _ils numeric; _balance numeric;
BEGIN
  IF auth.role() <> 'service_role' THEN RAISE EXCEPTION 'not allowed'; END IF;
  SELECT price_agorot INTO _p FROM public.action_pricing WHERE action_key = 'daily_buyer_scan';
  _ils := round(coalesce(_p, 0) / 100.0, 4);
  FOR r IN
    SELECT s.* FROM public.lead_daily_scans s
    WHERE s.enabled AND (s.last_run_at IS NULL OR s.last_run_at < now() - interval '11 hours')
    ORDER BY s.last_run_at NULLS FIRST LIMIT greatest(1, least(coalesce(_limit, 10), 50))
    FOR UPDATE SKIP LOCKED
  LOOP
    IF coalesce(r.last_charged_day, '1970-01-01'::date) <> _today AND _ils > 0 THEN
      SELECT balance_ils INTO _balance FROM public.credit_wallets WHERE user_id = r.workspace_owner_id;
      IF coalesce(_balance, 0) < _ils THEN
        UPDATE public.lead_daily_scans SET enabled = false, paused_reason = 'no_credits', updated_at = now() WHERE lead_daily_scans.lead_id = r.lead_id;
        CONTINUE;
      END IF;
      PERFORM set_config('app.txn_details', jsonb_build_object('lead_id', r.lead_id, 'price_agorot', _p)::text, true);
      PERFORM public.add_credit(r.workspace_owner_id, -_ils, 'action_charge', r.lead_id, 'daily_buyer_scan|1|סריקה יומית לאיתור נכסים מותאמים');
      PERFORM set_config('app.txn_details', '', true);
      UPDATE public.lead_daily_scans SET last_charged_day = _today WHERE lead_daily_scans.lead_id = r.lead_id;
    END IF;
    UPDATE public.lead_daily_scans SET last_run_at = now() WHERE lead_daily_scans.lead_id = r.lead_id;
    lead_id := r.lead_id; workspace_owner_id := r.workspace_owner_id; kind := r.kind;
    RETURN NEXT;
  END LOOP;
END $$;
REVOKE ALL ON FUNCTION public.claim_daily_buyer_scans(integer) FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_daily_buyer_scans(integer) TO service_role;

INSERT INTO public.deploy_migrations_applied(name) VALUES ('20261225100000_daily_buyer_scan') ON CONFLICT DO NOTHING;
