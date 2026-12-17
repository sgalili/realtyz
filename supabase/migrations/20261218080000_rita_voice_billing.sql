-- Every wallet movement records who started it and its details; Rita voice calls are billed per started minute.
ALTER TABLE public.credit_transactions ADD COLUMN IF NOT EXISTS actor_id uuid;
ALTER TABLE public.credit_transactions ADD COLUMN IF NOT EXISTS details jsonb;

CREATE OR REPLACE FUNCTION public.credit_transactions_actor()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
  NEW.actor_id := coalesce(NEW.actor_id, nullif(current_setting('app.txn_actor', true), '')::uuid, auth.uid());
  NEW.details := coalesce(NEW.details, nullif(current_setting('app.txn_details', true), '')::jsonb);
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS credit_transactions_actor ON public.credit_transactions;
CREATE TRIGGER credit_transactions_actor BEFORE INSERT ON public.credit_transactions FOR EACH ROW EXECUTE FUNCTION public.credit_transactions_actor();

CREATE OR REPLACE FUNCTION public.charge_rita_voice_call(_context_id uuid, _seconds integer)
RETURNS numeric LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE c public.rita_call_contexts%ROWTYPE; _p numeric; _minutes integer; _ils numeric; _label text; _actor uuid; _result numeric;
BEGIN
  IF auth.role() <> 'service_role' THEN RAISE EXCEPTION 'not allowed'; END IF;
  SELECT * INTO c FROM public.rita_call_contexts WHERE id = _context_id FOR UPDATE;
  IF c.id IS NULL OR c.workspace_owner_id IS NULL OR coalesce(c.source_context->>'bill', 'false') <> 'true' OR coalesce(_seconds, 0) <= 0 THEN RETURN NULL; END IF;
  IF EXISTS (SELECT 1 FROM public.credit_transactions WHERE reference_id = _context_id AND type = 'action_charge') THEN RETURN NULL; END IF;
  SELECT price_agorot INTO _p FROM public.action_pricing WHERE action_key = 'ai_call_minute';
  IF coalesce(_p, 0) <= 0 THEN RETURN NULL; END IF;
  _minutes := ceil(_seconds / 60.0)::integer;
  _ils := round(_p * _minutes / 100.0, 4);
  _label := CASE WHEN c.source = 'app_voice' THEN 'שיחה קולית עם ריטה באפליקציה' ELSE 'שיחת טלפון עם ריטה' END;
  _actor := CASE WHEN coalesce(c.source_context->>'requested_by', '') ~ '^[0-9a-f-]{36}$' THEN (c.source_context->>'requested_by')::uuid END;
  PERFORM set_config('app.txn_actor', coalesce(_actor::text, ''), true);
  PERFORM set_config('app.txn_details', jsonb_build_object(
    'channel', CASE WHEN c.source = 'app_voice' THEN 'app_voice' ELSE 'phone' END,
    'seconds', _seconds, 'minutes', _minutes, 'price_agorot', _p,
    'conversation_id', c.conversation_id, 'summary', left(coalesce(c.transcript_summary, ''), 400))::text, true);
  _result := public.add_credit(c.workspace_owner_id, -_ils, 'action_charge', _context_id, 'ai_call_minute|' || _minutes || '|' || _label);
  PERFORM set_config('app.txn_actor', '', true);
  PERFORM set_config('app.txn_details', '', true);
  RETURN _result;
END $$;
REVOKE ALL ON FUNCTION public.charge_rita_voice_call(uuid, integer) FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.charge_rita_voice_call(uuid, integer) TO service_role;

CREATE OR REPLACE FUNCTION public.get_my_wallet_ledger(_limit integer DEFAULT 200)
 RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE _owner uuid := public.current_workspace_owner();
BEGIN
  IF auth.uid() IS NULL OR NOT public.ws_current_access(_owner) THEN RAISE EXCEPTION 'workspace_access_denied'; END IF;
  RETURN coalesce((
    SELECT jsonb_agg(row_to_json(x) ORDER BY x.created_at DESC) FROM (
      SELECT t.id, t.amount_ils, t.type, t.note, t.created_at, t.reference_id, t.details,
        t.actor_id, coalesce(nullif(ap.full_name, ''), CASE WHEN t.actor_id IS NULL THEN NULL ELSE 'משתמש במרחב' END) AS actor_name,
        ch.tier, ch.gross, ch.extra_fee, ch.dispute_status,
        l.id AS listing_id, coalesce(nullif(l.property_title,''), l.address) AS listing_title, l.city AS listing_city,
        ld.full_name AS lead_name
      FROM public.credit_transactions t
      LEFT JOIN public.profiles ap ON ap.id = t.actor_id
      LEFT JOIN LATERAL (SELECT * FROM public.listing_lead_charges c WHERE c.lead_id = t.reference_id AND c.workspace_owner_id = _owner ORDER BY c.created_at DESC LIMIT 1) ch ON t.type LIKE 'affiliate_lead%'
      LEFT JOIN public.listings l ON l.id = ch.listing_id
      LEFT JOIN public.leads ld ON ld.id = t.reference_id AND ld.workspace_owner_id = _owner
      WHERE t.user_id = _owner
      ORDER BY t.created_at DESC LIMIT greatest(least(_limit, 1000), 1)
    ) x), '[]'::jsonb);
END $$;
REVOKE ALL ON FUNCTION public.get_my_wallet_ledger(integer) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.get_my_wallet_ledger(integer) TO authenticated;

INSERT INTO public.deploy_migrations_applied(name) VALUES ('20261218080000_rita_voice_billing') ON CONFLICT DO NOTHING;
