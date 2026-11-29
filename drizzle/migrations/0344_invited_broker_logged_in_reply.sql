DO $$ DECLARE definition text; BEGIN
 SELECT pg_get_functiondef('public.prepare_invited_broker_reply(text,text)'::regprocedure) INTO definition;
 IF position('o.first_login_at IS NULL AND COALESCE' in definition)=0 THEN RAISE EXCEPTION 'Unexpected invitation definition'; END IF;
 definition:=replace(definition,'o.first_login_at IS NULL AND COALESCE','(o.first_login_at IS NULL OR EXISTS(SELECT 1 FROM public.platform_system_settings WHERE id=true AND platform_mode=''brokers_only'')) AND COALESCE');
 EXECUTE definition;
 SELECT pg_get_functiondef('public.accept_invited_broker_demo(uuid,text,text,text,text)'::regprocedure) INTO definition;
 IF position('first_login_at IS NULL AND COALESCE' in definition)=0 THEN RAISE EXCEPTION 'Unexpected consent definition'; END IF;
 definition:=replace(definition,'first_login_at IS NULL AND COALESCE','(first_login_at IS NULL OR EXISTS(SELECT 1 FROM public.platform_system_settings WHERE id=true AND platform_mode=''brokers_only'')) AND COALESCE');
 EXECUTE definition;
END $$;