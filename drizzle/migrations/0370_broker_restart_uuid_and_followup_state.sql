DO $$ DECLARE definition text; BEGIN
 SELECT pg_get_functiondef('public.restart_broker_invitation(uuid,uuid)'::regprocedure) INTO definition;
 IF position('invitation_link_token=_request::text' IN definition)=0 THEN RAISE EXCEPTION 'Unexpected restart function'; END IF;
 definition:=replace(definition,'invitation_link_token=_request::text','invitation_link_token=_request');
 definition:=replace(definition,'recipient_phone text; started timestamptz;','recipient_phone text; started timestamptz; previous_followup jsonb;');
 definition:=replace(definition,'started:=clock_timestamp();','SELECT to_jsonb(f) INTO previous_followup FROM public.import_invitation_followups f WHERE user_id=_broker; started:=clock_timestamp();');
 definition:=replace(definition,'SET status=''cancelled'',queued_at=NULL,last_error=''Explicit invitation restart'' WHERE user_id=_broker AND status NOT IN (''sent'',''sending'')','SET status=''cancelled'',queued_at=NULL,message=NULL,sent_at=NULL,provider_message_id=NULL,last_error=''Explicit invitation restart'' WHERE user_id=_broker AND status<>''sending''');
 definition:=replace(definition,'''previous_journey'',to_jsonb(j),''run_started_at'',started','''previous_journey'',to_jsonb(j),''previous_followup'',previous_followup,''run_started_at'',started');
 EXECUTE definition;
END $$;