CREATE OR REPLACE FUNCTION public.prepare_invited_broker_reply(_phone text, _message text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE b public.admin_broker_onboarding; j public.broker_outreach_journeys; matches integer;
BEGIN
 IF auth.role() IS DISTINCT FROM 'service_role' THEN RAISE EXCEPTION 'forbidden' USING ERRCODE='42501'; END IF;
 IF _phone IS NULL OR _phone !~ '^9725[0-9]{8}$' OR COALESCE(length(_message),0)<1 THEN RETURN NULL; END IF;
 SELECT count(*) INTO matches FROM public.broker_whatsapp_contacts WHERE whatsapp_phone=_phone;
 IF matches<>1 THEN RETURN NULL; END IF;
 SELECT o.* INTO b FROM public.admin_broker_onboarding o JOIN public.broker_whatsapp_contacts c ON c.broker_id=o.user_id AND c.workspace_owner_id=o.user_id
 WHERE c.whatsapp_phone=_phone AND (o.first_login_at IS NULL OR EXISTS(SELECT 1 FROM public.platform_system_settings WHERE id=true AND platform_mode='brokers_only'))
 AND COALESCE(o.invited_at,o.email_invited_at) IS NOT NULL AND COALESCE(o.invitation_message_id,o.email_message_id) IS NOT NULL
 AND (o.imported_license_number IS NOT NULL OR o.invitation_restart_at IS NOT NULL OR EXISTS (
 SELECT 1 FROM public.broker_invitation_emails e WHERE e.broker_id=o.user_id AND e.message_id=o.email_message_id AND o.email_invited_at IS NOT NULL AND e.message_id IS NOT NULL AND NOT e.is_demo
 AND EXISTS(SELECT 1 FROM public.user_roles r WHERE r.user_id=e.created_by AND r.role::text='super_admin')));
 IF NOT FOUND OR EXISTS(SELECT 1 FROM public.demo_view_accounts WHERE user_id=b.user_id) OR (b.invitation_restart_at IS NULL AND EXISTS(SELECT 1 FROM public.user_roles WHERE user_id=b.user_id AND role::text IN ('developer','marketing_company'))) THEN RETURN NULL; END IF;
 INSERT INTO public.broker_outreach_journeys(broker_id,workspace_owner_id,created_by,enabled,message_consent_at,consent_note,outreach_channel,outreach_message_id,run_started_at)
 VALUES(b.user_id,b.user_id,b.created_by,true,clock_timestamp(),'Customer initiated WhatsApp reply: '||left(_message,300),'whatsapp',COALESCE(b.invitation_message_id,b.email_message_id),b.invitation_restart_at)
 ON CONFLICT(broker_id) DO UPDATE SET outreach_channel='whatsapp',outreach_message_id=EXCLUDED.outreach_message_id,message_consent_at=COALESCE(broker_outreach_journeys.message_consent_at,EXCLUDED.message_consent_at)
 WHERE broker_outreach_journeys.enabled AND broker_outreach_journeys.opted_out_at IS NULL AND broker_outreach_journeys.voice_status='not_requested'
 AND (broker_outreach_journeys.outreach_channel='email' OR (broker_outreach_journeys.run_started_at IS NOT NULL AND broker_outreach_journeys.outreach_message_id IS NULL));
 SELECT * INTO j FROM public.broker_outreach_journeys WHERE broker_id=b.user_id;
 IF NOT j.enabled OR j.opted_out_at IS NOT NULL THEN RETURN NULL; END IF;
 RETURN to_jsonb(j);
END $$;
REVOKE ALL ON FUNCTION public.prepare_invited_broker_reply(text,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.prepare_invited_broker_reply(text,text) TO service_role;