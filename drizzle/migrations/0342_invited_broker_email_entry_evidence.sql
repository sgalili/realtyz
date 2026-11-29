DO $$ DECLARE definition text; BEGIN
 SELECT pg_get_functiondef('public.prepare_invited_broker_reply(text,text)'::regprocedure) INTO definition;
 definition:=replace(definition,'o.invited_at IS NOT NULL AND o.invitation_message_id IS NOT NULL','COALESCE(o.invited_at,o.email_invited_at) IS NOT NULL AND COALESCE(o.invitation_message_id,o.email_message_id) IS NOT NULL');
 definition:=replace(definition,$old$'whatsapp',b.invitation_message_id)$old$,$new$'whatsapp',COALESCE(b.invitation_message_id,b.email_message_id))$new$);
 EXECUTE definition;
 SELECT pg_get_functiondef('public.accept_invited_broker_demo(uuid,text,text,text,text)'::regprocedure) INTO definition;
 definition:=replace(definition,'first_login_at IS NULL AND invited_at IS NOT NULL','first_login_at IS NULL AND COALESCE(invited_at,email_invited_at) IS NOT NULL');
 EXECUTE definition;
END $$;