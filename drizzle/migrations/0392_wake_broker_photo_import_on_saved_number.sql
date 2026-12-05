CREATE OR REPLACE FUNCTION public.wake_broker_whatsapp_avatar() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
 IF NEW.status='pending' AND (TG_OP='INSERT' OR NEW.whatsapp_phone IS DISTINCT FROM OLD.whatsapp_phone OR OLD.status<>'pending') THEN
  BEGIN
   PERFORM net.http_post(url:='https://gvylyghwfysvydygqdtf.supabase.co/functions/v1/broker-whatsapp-scanner',headers:=public.internal_call_headers(),body:=jsonb_build_object('action','avatar_tick','broker_id',NEW.broker_id),timeout_milliseconds:=10000);
  EXCEPTION WHEN OTHERS THEN
   RAISE WARNING 'broker avatar wake deferred';
  END;
 END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.wake_broker_whatsapp_avatar() FROM public,anon,authenticated;
CREATE TRIGGER broker_whatsapp_avatar_wake AFTER INSERT OR UPDATE OF whatsapp_phone,status ON public.broker_whatsapp_avatar_jobs FOR EACH ROW EXECUTE FUNCTION public.wake_broker_whatsapp_avatar();