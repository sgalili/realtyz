DO $$ DECLARE d text; BEGIN
 SELECT pg_get_functiondef('public.restart_broker_invitation_on_opening(text,text)'::regprocedure) INTO d;
 IF position('IF NOT FOUND OR o.user_id IS NULL THEN' IN d)=0 THEN RAISE EXCEPTION 'unexpected'; END IF;
 EXECUTE replace(d,'IF NOT FOUND OR o.user_id IS NULL THEN','IF o.user_id IS NULL THEN');
END $$;