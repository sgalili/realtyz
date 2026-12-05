ALTER TABLE public.broker_wa_scanner_settings ADD COLUMN IF NOT EXISTS reconnect_token uuid, ADD COLUMN IF NOT EXISTS reconnect_lease_until timestamptz, ADD COLUMN IF NOT EXISTS reconnect_after timestamptz;
CREATE OR REPLACE FUNCTION public.claim_broker_scanner_reconnect(_manual boolean DEFAULT false) RETURNS SETOF public.broker_wa_scanner_settings LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
 IF auth.role() IS DISTINCT FROM 'service_role' THEN RAISE EXCEPTION 'forbidden' USING ERRCODE='42501'; END IF;
 RETURN QUERY UPDATE public.broker_wa_scanner_settings s SET reconnect_token=gen_random_uuid(),reconnect_lease_until=now()+interval '45 seconds',reconnect_after=now()+interval '1 minute'
 WHERE s.id AND (s.reconnect_lease_until IS NULL OR s.reconnect_lease_until<now())
 AND (_manual OR ((s.reconnect_after IS NULL OR s.reconnect_after<=now()) AND (s.pause_reason IN('scanner_disconnected','scanner_provider_unavailable','configuration_changed','scanner_reconnect_pending') OR (s.enabled AND NOT s.paused AND s.connected IS FALSE)))) RETURNING s.*;
END $$;
REVOKE ALL ON FUNCTION public.claim_broker_scanner_reconnect(boolean) FROM public,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.claim_broker_scanner_reconnect(boolean) TO service_role;
CREATE OR REPLACE FUNCTION public.finish_broker_scanner_reconnect(_token uuid,_ok boolean,_reason text DEFAULT NULL) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
 IF auth.role() IS DISTINCT FROM 'service_role' THEN RAISE EXCEPTION 'forbidden' USING ERRCODE='42501'; END IF;
 UPDATE public.broker_wa_scanner_settings SET enabled=CASE WHEN _ok THEN true ELSE enabled END,paused=NOT _ok,
 pause_reason=CASE WHEN _ok THEN NULL ELSE coalesce(_reason,'scanner_provider_unavailable') END,
 connected=CASE WHEN _ok THEN true ELSE false END,reconnect_token=NULL,reconnect_lease_until=NULL,
 reconnect_after=CASE WHEN _ok THEN NULL ELSE now()+interval '1 minute' END,updated_at=now()
 WHERE id AND reconnect_token=_token AND reconnect_lease_until>now();
 RETURN FOUND;
END $$;
REVOKE ALL ON FUNCTION public.finish_broker_scanner_reconnect(uuid,boolean,text) FROM public,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.finish_broker_scanner_reconnect(uuid,boolean,text) TO service_role;