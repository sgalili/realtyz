CREATE OR REPLACE FUNCTION public.fence_broker_scanner_reconnect() RETURNS trigger LANGUAGE plpgsql SET search_path=public AS $$
BEGIN
 IF NEW.reconnect_token IS NOT NULL AND NEW.paused AND (
 (NEW.pause_reason IS DISTINCT FROM OLD.pause_reason AND coalesce(NEW.pause_reason,'') NOT IN('scanner_disconnected','scanner_provider_unavailable','configuration_changed','scanner_reconnect_pending'))
 OR NEW.send_errors>OLD.send_errors OR NEW.webhook_errors>OLD.webhook_errors
 ) THEN NEW.reconnect_token:=NULL; NEW.reconnect_lease_until:=NULL; END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.fence_broker_scanner_reconnect() FROM public,anon,authenticated;
CREATE TRIGGER broker_scanner_reconnect_safety_fence BEFORE UPDATE OF pause_reason,send_errors,webhook_errors ON public.broker_wa_scanner_settings FOR EACH ROW EXECUTE FUNCTION public.fence_broker_scanner_reconnect();