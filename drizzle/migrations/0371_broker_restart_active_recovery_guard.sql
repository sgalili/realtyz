DO $$ DECLARE definition text; BEGIN
 SELECT pg_get_functiondef('public.restart_broker_invitation(uuid,uuid)'::regprocedure) INTO definition;
 IF position('OR EXISTS(SELECT 1 FROM public.import_invitation_followups WHERE user_id=_broker AND status IN (''sending'',''needs_review''))' IN definition)=0 THEN RAISE EXCEPTION 'Unexpected restart guard'; END IF;
 definition:=replace(definition,'OR EXISTS(SELECT 1 FROM public.import_invitation_followups WHERE user_id=_broker AND status IN (''sending'',''needs_review''))','OR EXISTS(SELECT 1 FROM public.broker_outreach_recovery_jobs WHERE workspace_owner_id=_broker AND status=''processing'') OR EXISTS(SELECT 1 FROM public.import_invitation_followups WHERE user_id=_broker AND status IN (''sending'',''needs_review''))');
 EXECUTE definition;
END $$;