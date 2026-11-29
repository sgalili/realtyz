CREATE OR REPLACE FUNCTION public.prepare_invited_broker_reply(_phone text, _message text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE b public.admin_broker_onboarding; j public.broker_outreach_journeys; matches integer;
BEGIN
 IF auth.role() IS DISTINCT FROM 'service_role' THEN RAISE EXCEPTION 'forbidden' USING ERRCODE='42501'; END IF;
 IF _phone !~ '^9725[0-9]{8}$' OR length(_message)<1 THEN RETURN NULL; END IF;
 SELECT count(*) INTO matches FROM public.broker_whatsapp_contacts WHERE whatsapp_phone=_phone AND broker_id=workspace_owner_id;
 IF matches<>1 THEN RETURN NULL; END IF;
 SELECT o.* INTO b FROM public.admin_broker_onboarding o JOIN public.broker_whatsapp_contacts c ON c.broker_id=o.user_id AND c.workspace_owner_id=o.user_id WHERE c.whatsapp_phone=_phone AND (o.first_login_at IS NULL OR EXISTS(SELECT 1 FROM public.platform_system_settings WHERE id=true AND platform_mode='brokers_only')) AND COALESCE(o.invited_at,o.email_invited_at) IS NOT NULL AND COALESCE(o.invitation_message_id,o.email_message_id) IS NOT NULL AND o.imported_license_number IS NOT NULL;
 IF NOT FOUND OR EXISTS(SELECT 1 FROM public.demo_view_accounts WHERE user_id=b.user_id) OR EXISTS(SELECT 1 FROM public.user_roles WHERE user_id=b.user_id AND role::text IN ('developer','marketing_company')) THEN RETURN NULL; END IF;
 INSERT INTO public.broker_outreach_journeys(broker_id,workspace_owner_id,created_by,enabled,message_consent_at,consent_note,outreach_channel,outreach_message_id) VALUES(b.user_id,b.user_id,b.created_by,true,clock_timestamp(),'Customer initiated WhatsApp reply: '||left(_message,300),'whatsapp',COALESCE(b.invitation_message_id,b.email_message_id)) ON CONFLICT(broker_id) DO UPDATE SET outreach_channel='whatsapp',outreach_message_id=EXCLUDED.outreach_message_id WHERE broker_outreach_journeys.enabled AND broker_outreach_journeys.opted_out_at IS NULL AND broker_outreach_journeys.voice_status='not_requested' AND broker_outreach_journeys.outreach_channel='email';
 SELECT * INTO j FROM public.broker_outreach_journeys WHERE broker_id=b.user_id;
 IF NOT j.enabled OR j.opted_out_at IS NOT NULL THEN RETURN NULL; END IF;
 RETURN to_jsonb(j);
END $$;
REVOKE ALL ON FUNCTION public.prepare_invited_broker_reply(text,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.prepare_invited_broker_reply(text,text) TO service_role;

CREATE OR REPLACE FUNCTION public.record_broker_outreach_reply(_broker uuid, _message text, _kind text, _text text, _reply_to text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE j public.broker_outreach_journeys; o public.admin_broker_onboarding; _login boolean; _followup_cron bigint; _message_body text;
BEGIN
 IF auth.role() IS DISTINCT FROM 'service_role' THEN RAISE EXCEPTION 'forbidden' USING ERRCODE='42501'; END IF;
 IF _kind NOT IN ('positive','opt_out') THEN RAISE EXCEPTION 'invalid_reply_kind'; END IF;
 SELECT * INTO j FROM public.broker_outreach_journeys WHERE broker_id=_broker FOR UPDATE;
 IF NOT FOUND OR NOT j.enabled OR j.outreach_message_id IS NULL OR j.opted_out_at IS NOT NULL OR (_reply_to IS NOT NULL AND _reply_to<>j.outreach_message_id) THEN RETURN NULL; END IF;
 IF EXISTS(SELECT 1 FROM public.broker_outreach_events WHERE event_key='whatsapp:'||_message) THEN RETURN to_jsonb(j); END IF;
 INSERT INTO public.broker_outreach_events(broker_id,workspace_owner_id,event_key,kind,detail) VALUES(_broker,_broker,'whatsapp:'||_message,CASE WHEN _kind='opt_out' THEN 'opt_out' ELSE 'positive_reply' END,jsonb_build_object('text',left(_text,4000),'reply_to',_reply_to));
 UPDATE public.broker_outreach_journeys SET opted_out_at=CASE WHEN _kind='opt_out' THEN now() ELSE opted_out_at END,enabled=CASE WHEN _kind='opt_out' THEN false ELSE enabled END,cancel_requested_at=CASE WHEN _kind='opt_out' THEN now() ELSE cancel_requested_at END,stage=CASE WHEN _kind='opt_out' THEN 'opted_out' ELSE 'interested' END,interested_at=CASE WHEN _kind='positive' THEN COALESCE(interested_at,now()) ELSE interested_at END,voice_status=CASE WHEN _kind='positive' AND voice_status='not_requested' THEN 'pending' ELSE voice_status END,updated_at=now() WHERE broker_id=_broker RETURNING * INTO j;
 IF _kind='opt_out' THEN
  SELECT cron_job_id INTO _followup_cron FROM public.import_invitation_followups WHERE user_id=_broker;
  UPDATE public.import_invitation_followups SET status='cancelled' WHERE user_id=_broker AND status IN ('scheduled','pending');
  IF _followup_cron IS NOT NULL THEN PERFORM cron.unschedule(_followup_cron); END IF;
 ELSIF j.outreach_channel='whatsapp' THEN
  SELECT * INTO o FROM public.admin_broker_onboarding WHERE user_id=_broker;
  _login := o.first_login_at IS NOT NULL OR EXISTS(SELECT 1 FROM auth.users u WHERE u.id=_broker AND u.last_sign_in_at IS NOT NULL);
  IF o.user_id IS NOT NULL AND o.imported_license_number IS NOT NULL AND NOT _login
    AND EXISTS(SELECT 1 FROM public.platform_system_settings WHERE id=true AND platform_mode='brokers_only') THEN
   SELECT CASE WHEN p.gender='female' THEN
    'היכנסי עכשיו: החשבון שלך כבר מוכן, וההרשמה חינם. כדאי לך לראות את הנכסים ולהתחיל לעבוד עם הפרסום האוטומטי, סינון הלידים וההתאמות החכמות. זו הצעה חד פעמית מריטה, והיא לא תישלח שוב.' ELSE
    'היכנס עכשיו: החשבון שלך כבר מוכן, וההרשמה חינם. כדאי לך לראות את הנכסים ולהתחיל לעבוד עם הפרסום האוטומטי, סינון הלידים וההתאמות החכמות. זו הצעה חד פעמית מריטה, והיא לא תישלח שוב.' END
    INTO _message_body FROM public.profiles p WHERE p.id=_broker;
   PERFORM public.schedule_import_invitation_followup(_broker,now()+interval '60 seconds',coalesce(_message_body,'היכנס עכשיו: החשבון שלך כבר מוכן, וההרשמה חינם. זו הצעה חד פעמית מריטה, והיא לא תישלח שוב.'));
  END IF;
 END IF;
 RETURN to_jsonb(j);
END $$;
REVOKE ALL ON FUNCTION public.record_broker_outreach_reply(uuid,text,text,text,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.record_broker_outreach_reply(uuid,text,text,text,text) TO service_role;

REVOKE ALL ON FUNCTION public.prepare_invited_broker_reply(text) FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION public.record_broker_outreach_reply(uuid,text,text,text) FROM PUBLIC,anon,authenticated;
COMMENT ON FUNCTION public.prepare_invited_broker_reply(text) IS 'DEPRECATED: replaced by prepare_invited_broker_reply(text,text).';
COMMENT ON FUNCTION public.record_broker_outreach_reply(uuid,text,text,text) IS 'DEPRECATED: replaced by record_broker_outreach_reply(uuid,text,text,text,text).';