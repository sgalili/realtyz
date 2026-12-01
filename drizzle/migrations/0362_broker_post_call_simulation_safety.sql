DO $$ DECLARE definition text; BEGIN
 SELECT pg_get_functiondef('public.sync_rita_post_call(uuid,text,jsonb)'::regprocedure) INTO definition;
 IF position('IF c.workspace_owner_id IS NOT NULL THEN' IN definition)=0 OR position('IF role_name=''broker_invite'' THEN' IN definition)=0 THEN RAISE EXCEPTION 'Unexpected post-call function shape'; END IF;
 definition:=replace(definition,'IF c.workspace_owner_id IS NOT NULL THEN','IF c.workspace_owner_id IS NOT NULL AND nullif(c.source_context->>''simulation_run'','''') IS NULL THEN');
 definition:=replace(definition,'IF role_name=''broker_invite'' THEN','IF role_name=''broker_invite'' AND EXISTS(SELECT 1 FROM public.broker_outreach_journeys WHERE broker_id=c.workspace_owner_id) THEN');
 EXECUTE definition;
END $$;