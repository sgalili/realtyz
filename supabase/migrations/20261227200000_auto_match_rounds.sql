-- Automatic matching rounds (09:00, 13:00, 18:00 Israel time) for clients with a daily scan on.
-- Rita prepares a draft for each client with new properties that pass every must-have; nothing is sent
-- before the broker approves it in the chat. The memory keeps what was offered, sent or rejected,
-- so a property is never offered twice and rejections steer the next rounds.

CREATE TABLE IF NOT EXISTS public.lead_match_memory (
  lead_id uuid NOT NULL REFERENCES public.leads(id) ON DELETE CASCADE,
  property_key text NOT NULL,
  workspace_owner_id uuid NOT NULL,
  property_url text,
  neighborhood text,
  price numeric,
  direction text NOT NULL DEFAULT 'client' CHECK (direction IN ('client', 'reverse')),
  status text NOT NULL DEFAULT 'suggested' CHECK (status IN ('suggested', 'sent', 'rejected')),
  draft_id uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (lead_id, property_key)
);
CREATE INDEX IF NOT EXISTS lead_match_memory_draft_idx ON public.lead_match_memory (draft_id);
CREATE INDEX IF NOT EXISTS lead_match_memory_workspace_idx ON public.lead_match_memory (workspace_owner_id, created_at DESC);
ALTER TABLE public.lead_match_memory ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS lead_match_memory_member_select ON public.lead_match_memory;
CREATE POLICY lead_match_memory_member_select ON public.lead_match_memory FOR SELECT TO authenticated
  USING (public.is_workspace_member(workspace_owner_id));
REVOKE ALL ON public.lead_match_memory FROM anon, authenticated;
GRANT SELECT ON public.lead_match_memory TO authenticated;

-- Approving or rejecting an automatic-match draft updates the memory of its properties.
CREATE OR REPLACE FUNCTION public.sync_auto_match_memory()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
  IF coalesce(NEW.metadata->>'auto_match', '') <> 'true' OR NEW.status IS NOT DISTINCT FROM OLD.status THEN RETURN NEW; END IF;
  IF NEW.status IN ('posted', 'approved', 'sent') THEN
    UPDATE public.lead_match_memory SET status = 'sent', updated_at = now() WHERE draft_id = NEW.id;
  ELSIF NEW.status = 'rejected' AND coalesce(NEW.rejection_reason, '') <> 'superseded' THEN
    UPDATE public.lead_match_memory SET status = 'rejected', updated_at = now() WHERE draft_id = NEW.id;
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS approval_queue_auto_match_memory ON public.approval_queue;
CREATE TRIGGER approval_queue_auto_match_memory AFTER UPDATE OF status ON public.approval_queue
  FOR EACH ROW EXECUTE FUNCTION public.sync_auto_match_memory();

-- Three rounds a day: a client is claimed at most once per round (3 hours apart), still charged once a day.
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
    WHERE s.enabled AND (s.last_run_at IS NULL OR s.last_run_at < now() - interval '3 hours')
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

NOTIFY pgrst, 'reload schema';
INSERT INTO public.deploy_migrations_applied(name) VALUES ('20261227200000_auto_match_rounds') ON CONFLICT DO NOTHING;
