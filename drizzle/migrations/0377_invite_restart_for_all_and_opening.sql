DO $$ DECLARE definition text; BEGIN
 SELECT pg_get_functiondef('public.restart_broker_invitation(uuid,uuid)'::regprocedure) INTO definition;
 IF position('IF NOT FOUND THEN RAISE EXCEPTION ''managed_onboarding_required''; END IF;' IN definition)=0 THEN RAISE EXCEPTION 'Unexpected onboarding guard'; END IF;
 definition:=replace(definition,'IF NOT FOUND THEN RAISE EXCEPTION ''managed_onboarding_required''; END IF;',
 'IF NOT FOUND THEN
   IF NOT EXISTS(SELECT 1 FROM public.profiles WHERE id=_broker) THEN RAISE EXCEPTION ''invalid_restart_target''; END IF;
   INSERT INTO public.admin_broker_onboarding(user_id,created_by,contact_status) VALUES(_broker,auth.uid(),''pending_contact'') ON CONFLICT(user_id) DO NOTHING;
   SELECT * INTO o FROM public.admin_broker_onboarding WHERE user_id=_broker FOR UPDATE;
  END IF;');
 EXECUTE definition;
END $$;

CREATE OR REPLACE FUNCTION public.restart_broker_invitation_on_opening(_phone text, _message text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE b uuid; o public.admin_broker_onboarding; j public.broker_outreach_journeys; started timestamptz; req uuid;
BEGIN
 IF _phone !~ '^[0-9]{8,15}$' OR coalesce(_message,'')='' THEN RETURN jsonb_build_object('restarted',false,'reason','invalid'); END IF;
 IF (SELECT count(*) FROM public.broker_whatsapp_contacts WHERE whatsapp_phone=_phone)<>1 THEN RETURN jsonb_build_object('restarted',false,'reason','no_unique_contact'); END IF;
 SELECT broker_id INTO b FROM public.broker_whatsapp_contacts WHERE whatsapp_phone=_phone;
 IF EXISTS(SELECT 1 FROM public.demo_view_accounts WHERE user_id=b) THEN RETURN jsonb_build_object('restarted',false,'reason','demo'); END IF;
 req:=md5('opening:'||_message)::uuid;
 SELECT * INTO o FROM public.admin_broker_onboarding WHERE user_id=b FOR UPDATE;
 IF FOUND AND o.invitation_link_token=req THEN RETURN jsonb_build_object('restarted',true,'duplicate',true); END IF;
 SELECT * INTO j FROM public.broker_outreach_journeys WHERE broker_id=b FOR UPDATE;
 IF j.opted_out_at IS NOT NULL THEN RETURN jsonb_build_object('restarted',false,'reason','opted_out'); END IF;
 IF j.voice_status IN ('generating','sending','needs_review') OR j.call_status='scheduling' OR (j.call_status='pending' AND j.call_provider_id IS NOT NULL)
  OR EXISTS(SELECT 1 FROM public.broker_outreach_recovery_jobs WHERE workspace_owner_id=b AND status='processing')
  OR EXISTS(SELECT 1 FROM public.import_invitation_followups WHERE user_id=b AND status IN ('sending','needs_review')) THEN
  RETURN jsonb_build_object('restarted',false,'reason','outgoing_work_requires_review'); END IF;
 started:=clock_timestamp();
 IF NOT FOUND OR o.user_id IS NULL THEN
  INSERT INTO public.admin_broker_onboarding(user_id,created_by,contact_status) VALUES(b,b,'pending_contact') ON CONFLICT(user_id) DO NOTHING;
 END IF;
 UPDATE public.broker_invite_queue SET status='returned',updated_at=started WHERE broker_id=b AND status<>'returned';
 UPDATE public.broker_outreach_recovery_jobs SET status='cancelled',last_error='Opening phrase restart',updated_at=started WHERE workspace_owner_id=b AND status<>'accepted';
 UPDATE public.import_invitation_followups SET status='cancelled',queued_at=NULL,message=NULL,sent_at=NULL,provider_message_id=NULL,last_error='Opening phrase restart' WHERE user_id=b AND status<>'sending';
 UPDATE public.admin_broker_onboarding SET first_login_at=NULL,invited_at=NULL,invitation_message_id=NULL,email_invited_at=NULL,email_message_id=NULL,first_invitation_at=NULL,first_invitation_channel=NULL,invitation_clicked_at=NULL,invitation_link_token=req,invitation_restart_at=started,contact_status='pending_contact',contact_completed_at=NULL,contact_completed_by=NULL WHERE user_id=b;
 UPDATE public.broker_outreach_journeys SET enabled=true,stage='prepared',outreach_message_id=NULL,outreach_channel=NULL,interested_at=NULL,otp_verified_at=NULL,otp_verified_phone=NULL,first_otp_login_at=NULL,call_consent_at=NULL,call_due_at=NULL,call_status='not_scheduled',cancel_requested_at=NULL,call_provider_id=NULL,call_provider=NULL,voice_status='not_requested',voice_message_id=NULL,last_error=NULL,updated_at=started,run_started_at=started WHERE broker_id=b;
 INSERT INTO public.audit_logs(actor_id,action,target_table,target_id,details) VALUES(b,'broker.invitation_restarted_by_opening','admin_broker_onboarding',b::text,jsonb_build_object('message_id',_message,'previous_onboarding',to_jsonb(o),'previous_journey',to_jsonb(j),'run_started_at',started));
 RETURN jsonb_build_object('restarted',true,'broker_id',b,'run_started_at',started);
END $$;
REVOKE ALL ON FUNCTION public.restart_broker_invitation_on_opening(text,text) FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.restart_broker_invitation_on_opening(text,text) TO service_role;