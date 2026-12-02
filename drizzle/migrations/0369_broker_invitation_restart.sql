ALTER TABLE public.admin_broker_onboarding ADD COLUMN invitation_restart_at timestamptz;
ALTER TABLE public.broker_outreach_journeys ADD COLUMN run_started_at timestamptz;
COMMENT ON COLUMN public.admin_broker_onboarding.invitation_restart_at IS 'Explicit Super Admin invitation restart; does not modify Auth login or verified identity.';
COMMENT ON COLUMN public.broker_outreach_journeys.run_started_at IS 'Current restarted invitation boundary; older events remain historical only.';

CREATE OR REPLACE FUNCTION public.restart_broker_invitation(_broker uuid, _request uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE o public.admin_broker_onboarding; j public.broker_outreach_journeys; recipient_phone text; started timestamptz;
BEGIN
 IF auth.uid() IS NULL OR NOT public.has_role(auth.uid(),'super_admin') OR EXISTS(SELECT 1 FROM public.demo_view_accounts WHERE user_id=auth.uid()) THEN RAISE EXCEPTION 'forbidden' USING ERRCODE='42501'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.platform_system_settings WHERE id=true AND platform_mode='brokers_only') THEN RAISE EXCEPTION 'broker_mode_required'; END IF;
 IF _request IS NULL OR _broker IS NULL OR EXISTS(SELECT 1 FROM public.demo_view_accounts WHERE user_id=_broker) OR NOT EXISTS(SELECT 1 FROM public.user_roles WHERE user_id=_broker AND role::text IN ('agent','lead_agent','managing_broker','junior_agent')) OR EXISTS(SELECT 1 FROM public.user_roles WHERE user_id=_broker AND role::text IN ('super_admin','developer','marketing_company')) THEN RAISE EXCEPTION 'broker_required'; END IF;
 SELECT * INTO o FROM public.admin_broker_onboarding WHERE user_id=_broker FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'managed_onboarding_required'; END IF;
 IF o.invitation_restart_at IS NOT NULL AND o.invitation_link_token::text=_request::text THEN RETURN jsonb_build_object('restarted',true,'duplicate',true,'run_started_at',o.invitation_restart_at); END IF;
 SELECT whatsapp_phone INTO recipient_phone FROM public.broker_whatsapp_contacts WHERE broker_id=_broker AND workspace_owner_id=_broker;
 IF recipient_phone IS NULL OR recipient_phone !~ '^9725[0-9]{8}$' OR (SELECT count(*) FROM public.broker_whatsapp_contacts WHERE whatsapp_phone=recipient_phone)<>1 THEN RAISE EXCEPTION 'saved_personal_whatsapp_required'; END IF;
 SELECT * INTO j FROM public.broker_outreach_journeys WHERE broker_id=_broker FOR UPDATE;
 IF j.opted_out_at IS NOT NULL THEN RAISE EXCEPTION 'recipient_opted_out'; END IF;
 IF j.voice_status IN ('generating','sending','needs_review') OR j.call_status='scheduling' OR (j.call_status='pending' AND j.call_provider_id IS NOT NULL)
 OR EXISTS(SELECT 1 FROM public.broker_invitation_sends WHERE broker_id=_broker AND status IN ('sending','unknown') AND created_at>=COALESCE(o.invitation_restart_at,'-infinity'::timestamptz))
 OR EXISTS(SELECT 1 FROM public.import_invitation_followups WHERE user_id=_broker AND status IN ('sending','needs_review')) THEN RAISE EXCEPTION 'outgoing_work_requires_review'; END IF;
 started:=clock_timestamp();
 UPDATE public.broker_invite_queue SET status='returned',updated_at=started WHERE broker_id=_broker AND status<>'returned';
 UPDATE public.broker_outreach_recovery_jobs SET status='cancelled',last_error='Explicit invitation restart',updated_at=started WHERE workspace_owner_id=_broker AND status<>'accepted';
 UPDATE public.import_invitation_followups SET status='cancelled',queued_at=NULL,last_error='Explicit invitation restart' WHERE user_id=_broker AND status NOT IN ('sent','sending');
 UPDATE public.admin_broker_onboarding SET created_by=auth.uid(),first_login_at=NULL,invited_at=NULL,invitation_message_id=NULL,email_invited_at=NULL,email_message_id=NULL,first_invitation_at=NULL,first_invitation_channel=NULL,invitation_clicked_at=NULL,invitation_link_token=_request::text,invitation_restart_at=started,contact_status='pending_contact',contact_completed_at=NULL,contact_completed_by=NULL WHERE user_id=_broker;
 INSERT INTO public.broker_outreach_journeys(broker_id,workspace_owner_id,created_by,enabled,stage,run_started_at)
 VALUES(_broker,_broker,auth.uid(),true,'prepared',started)
 ON CONFLICT(broker_id) DO UPDATE SET created_by=auth.uid(),enabled=true,stage='prepared',outreach_message_id=NULL,outreach_channel=NULL,interested_at=NULL,otp_verified_at=NULL,otp_verified_phone=NULL,first_otp_login_at=NULL,call_consent_at=NULL,call_due_at=NULL,call_status='not_scheduled',cancel_requested_at=NULL,call_provider_id=NULL,call_provider=NULL,voice_status='not_requested',voice_message_id=NULL,last_error=NULL,updated_at=started,run_started_at=started;
 DELETE FROM public.visitor_whatsapp_sessions WHERE phone=recipient_phone;
 INSERT INTO public.audit_logs(actor_id,action,target_table,target_id,details) VALUES(auth.uid(),'broker.invitation_restarted','admin_broker_onboarding',_broker::text,jsonb_build_object('request_id',_request,'previous_onboarding',to_jsonb(o),'previous_journey',to_jsonb(j),'run_started_at',started));
 RETURN jsonb_build_object('restarted',true,'run_started_at',started);
END $$;
REVOKE ALL ON FUNCTION public.restart_broker_invitation(uuid,uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.restart_broker_invitation(uuid,uuid) TO authenticated,service_role;

CREATE OR REPLACE FUNCTION public.prepare_invited_broker_reply(_phone text, _message text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE b public.admin_broker_onboarding; j public.broker_outreach_journeys; matches integer;
BEGIN
 IF auth.role() IS DISTINCT FROM 'service_role' THEN RAISE EXCEPTION 'forbidden' USING ERRCODE='42501'; END IF;
 IF _phone !~ '^9725[0-9]{8}$' OR length(_message)<1 THEN RETURN NULL; END IF;
 SELECT count(*) INTO matches FROM public.broker_whatsapp_contacts WHERE whatsapp_phone=_phone AND broker_id=workspace_owner_id;
 IF matches<>1 THEN RETURN NULL; END IF;
 SELECT o.* INTO b FROM public.admin_broker_onboarding o JOIN public.broker_whatsapp_contacts c ON c.broker_id=o.user_id AND c.workspace_owner_id=o.user_id WHERE c.whatsapp_phone=_phone AND (o.first_login_at IS NULL OR EXISTS(SELECT 1 FROM public.platform_system_settings WHERE id=true AND platform_mode='brokers_only')) AND COALESCE(o.invited_at,o.email_invited_at) IS NOT NULL AND COALESCE(o.invitation_message_id,o.email_message_id) IS NOT NULL AND (o.imported_license_number IS NOT NULL OR (o.invitation_restart_at IS NOT NULL AND EXISTS(SELECT 1 FROM public.user_roles WHERE user_id=o.user_id AND role::text IN ('agent','lead_agent','managing_broker','junior_agent'))));
 IF NOT FOUND OR EXISTS(SELECT 1 FROM public.demo_view_accounts WHERE user_id=b.user_id) OR EXISTS(SELECT 1 FROM public.user_roles WHERE user_id=b.user_id AND role::text IN ('developer','marketing_company')) THEN RETURN NULL; END IF;
 INSERT INTO public.broker_outreach_journeys(broker_id,workspace_owner_id,created_by,enabled,message_consent_at,consent_note,outreach_channel,outreach_message_id,run_started_at) VALUES(b.user_id,b.user_id,b.created_by,true,clock_timestamp(),'Customer initiated WhatsApp reply: '||left(_message,300),'whatsapp',COALESCE(b.invitation_message_id,b.email_message_id),b.invitation_restart_at)
 ON CONFLICT(broker_id) DO UPDATE SET outreach_channel='whatsapp',outreach_message_id=EXCLUDED.outreach_message_id,message_consent_at=COALESCE(broker_outreach_journeys.message_consent_at,EXCLUDED.message_consent_at)
 WHERE broker_outreach_journeys.enabled AND broker_outreach_journeys.opted_out_at IS NULL AND broker_outreach_journeys.voice_status='not_requested' AND (broker_outreach_journeys.outreach_channel='email' OR (broker_outreach_journeys.run_started_at IS NOT NULL AND broker_outreach_journeys.outreach_message_id IS NULL));
 SELECT * INTO j FROM public.broker_outreach_journeys WHERE broker_id=b.user_id;
 IF NOT j.enabled OR j.opted_out_at IS NOT NULL THEN RETURN NULL; END IF;
 RETURN to_jsonb(j);
END $$;
REVOKE ALL ON FUNCTION public.prepare_invited_broker_reply(text,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.prepare_invited_broker_reply(text,text) TO service_role;