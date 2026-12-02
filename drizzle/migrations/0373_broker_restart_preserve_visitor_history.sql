DO $$ DECLARE definition text; BEGIN
 SELECT pg_get_functiondef('public.restart_broker_invitation(uuid,uuid)'::regprocedure) INTO definition;
 IF position('IF recipient_phone ~ ''^9725[0-9]{8}$'' AND (SELECT count(*) FROM public.broker_whatsapp_contacts WHERE whatsapp_phone=recipient_phone)=1 THEN' IN definition)=0 THEN RAISE EXCEPTION 'Unexpected visitor reset guard'; END IF;
 definition:=replace(definition,' IF recipient_phone ~ ''^9725[0-9]{8}$'' AND (SELECT count(*) FROM public.broker_whatsapp_contacts WHERE whatsapp_phone=recipient_phone)=1 THEN
  DELETE FROM public.visitor_whatsapp_sessions WHERE phone=recipient_phone;
 END IF;',' -- Keep visitor sessions and messages; the restarted broker journey takes priority on reply.');
 EXECUTE definition;
END $$;