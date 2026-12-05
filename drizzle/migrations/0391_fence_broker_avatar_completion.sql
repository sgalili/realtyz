CREATE OR REPLACE FUNCTION public.finish_broker_whatsapp_avatar(_broker uuid,_token uuid,_phone text,_outcome text,_url text DEFAULT NULL) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE j public.broker_whatsapp_avatar_jobs; outcome text; phone_matches boolean;
BEGIN
 IF auth.role() IS DISTINCT FROM 'service_role' THEN RAISE EXCEPTION 'forbidden' USING ERRCODE='42501'; END IF;
 IF _outcome NOT IN('saved','none','failed','skipped') THEN RAISE EXCEPTION 'invalid_outcome'; END IF;
 -- Contact writes lock the contact before their queue trigger; completion uses the identical order.
 PERFORM 1 FROM public.broker_whatsapp_contacts WHERE broker_id=_broker AND whatsapp_phone=_phone FOR UPDATE;
 phone_matches:=FOUND;
 SELECT * INTO j FROM public.broker_whatsapp_avatar_jobs WHERE broker_id=_broker AND lease_token=_token AND whatsapp_phone=_phone AND status='processing' FOR UPDATE;
 IF NOT FOUND THEN RETURN false; END IF;
 outcome:=_outcome;
 IF NOT phone_matches OR EXISTS(SELECT 1 FROM public.broker_whatsapp_shared_numbers WHERE whatsapp_phone=_phone) THEN outcome:='skipped'; END IF;
 IF outcome='saved' THEN
  IF _url IS NULL OR _url !~ '^https://' THEN RAISE EXCEPTION 'invalid_photo'; END IF;
  UPDATE public.profiles SET avatar_url=_url WHERE id=_broker AND nullif(trim(avatar_url),'') IS NULL;
  IF NOT FOUND THEN outcome:='skipped'; END IF;
 END IF;
 UPDATE public.broker_whatsapp_avatar_jobs SET status=outcome,lease_token=NULL,lease_until=NULL,
 next_attempt_at=now()+CASE WHEN j.attempts<3 THEN interval '5 minutes' ELSE interval '6 hours' END,updated_at=now() WHERE broker_id=_broker;
 RETURN outcome=_outcome;
END $$;
REVOKE ALL ON FUNCTION public.finish_broker_whatsapp_avatar(uuid,uuid,text,text,text) FROM public,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.finish_broker_whatsapp_avatar(uuid,uuid,text,text,text) TO service_role;