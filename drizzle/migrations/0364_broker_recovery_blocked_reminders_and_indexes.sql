CREATE INDEX broker_outreach_recovery_context_id ON public.broker_outreach_recovery_jobs(context_id);
CREATE INDEX broker_outreach_recovery_owner_id ON public.broker_outreach_recovery_jobs(workspace_owner_id);
DO $$ DECLARE definition text; BEGIN
 SELECT pg_get_functiondef('public.enqueue_broker_nonresponse_reminder()'::regprocedure) INTO definition;
 definition:=replace(definition,'sender_owner_id,due_at,invitation_at)','sender_owner_id,due_at,invitation_at,status)');
 definition:=replace(definition,'NEW.invited_at+interval ''24 hours'',NEW.invited_at)','NEW.invited_at+interval ''24 hours'',NEW.invited_at,CASE WHEN EXISTS(SELECT 1 FROM public.platform_system_settings WHERE id=true AND broker_nonresponse_template_name IS NOT NULL) THEN ''pending'' ELSE ''blocked_template'' END)');
 EXECUTE definition;
 SELECT pg_get_functiondef('public.claim_broker_outreach_recovery_jobs(integer)'::regprocedure) INTO definition;
 definition:=replace(definition,'FOR r IN SELECT','UPDATE public.broker_outreach_recovery_jobs SET status=''pending'',updated_at=now() WHERE kind=''post_call'' AND status=''processing'' AND updated_at<now()-interval ''10 minutes''; UPDATE public.broker_outreach_recovery_jobs SET status=''needs_review'',last_error=''Reminder send outcome requires review'',updated_at=now() WHERE kind=''nonresponse_24h'' AND status=''processing'' AND updated_at<now()-interval ''10 minutes''; FOR r IN SELECT');
 EXECUTE definition;
END $$;