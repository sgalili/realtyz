-- The in-app voice call with Rita has its own, lower price (2 credits = 50 agorot a minute); phone calls keep ai_call_minute.
INSERT INTO public.action_pricing(action_key, label_he, unit_he, price_agorot, sort_order)
SELECT 'ai_voice_app_minute', 'שיחה קולית עם ריטה באפליקציה', 'דקה', 50,
  coalesce((SELECT sort_order FROM public.action_pricing WHERE action_key = 'ai_call_minute'), 0)
WHERE NOT EXISTS (SELECT 1 FROM public.action_pricing WHERE action_key = 'ai_voice_app_minute');

CREATE OR REPLACE FUNCTION public.charge_rita_voice_call(_context_id uuid, _seconds integer)
RETURNS numeric LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE c public.rita_call_contexts%ROWTYPE; _p numeric; _minutes integer; _ils numeric; _label text; _actor uuid; _result numeric; _key text;
BEGIN
  IF auth.role() <> 'service_role' THEN RAISE EXCEPTION 'not allowed'; END IF;
  SELECT * INTO c FROM public.rita_call_contexts WHERE id = _context_id FOR UPDATE;
  IF c.id IS NULL OR c.workspace_owner_id IS NULL OR coalesce(c.source_context->>'bill', 'false') <> 'true' OR coalesce(_seconds, 0) <= 0 THEN RETURN NULL; END IF;
  IF EXISTS (SELECT 1 FROM public.credit_transactions WHERE reference_id = _context_id AND type = 'action_charge') THEN RETURN NULL; END IF;
  _key := CASE WHEN c.source = 'app_voice' THEN 'ai_voice_app_minute' ELSE 'ai_call_minute' END;
  SELECT price_agorot INTO _p FROM public.action_pricing WHERE action_key = _key;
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
  _result := public.add_credit(c.workspace_owner_id, -_ils, 'action_charge', _context_id, _key || '|' || _minutes || '|' || _label);
  PERFORM set_config('app.txn_actor', '', true);
  PERFORM set_config('app.txn_details', '', true);
  RETURN _result;
END $$;
REVOKE ALL ON FUNCTION public.charge_rita_voice_call(uuid, integer) FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.charge_rita_voice_call(uuid, integer) TO service_role;

INSERT INTO public.deploy_migrations_applied(name) VALUES ('20261218120000_rita_app_voice_price') ON CONFLICT DO NOTHING;
