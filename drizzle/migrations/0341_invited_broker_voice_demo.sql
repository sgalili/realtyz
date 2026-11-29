CREATE OR REPLACE FUNCTION public.prepare_invited_broker_reply(_phone text,_message text) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE b public.admin_broker_onboarding; j public.broker_outreach_journeys; matches integer;
BEGIN
 IF auth.role() IS DISTINCT FROM 'service_role' THEN RAISE EXCEPTION 'forbidden' USING ERRCODE='42501'; END IF;
 IF _phone !~ '^9725[0-9]{8}$' OR length(_message)<1 THEN RETURN NULL; END IF;
 SELECT count(*) INTO matches FROM public.broker_whatsapp_contacts WHERE whatsapp_phone=_phone AND broker_id=workspace_owner_id;
 IF matches<>1 THEN RETURN NULL; END IF;
 SELECT o.* INTO b FROM public.admin_broker_onboarding o JOIN public.broker_whatsapp_contacts c ON c.broker_id=o.user_id AND c.workspace_owner_id=o.user_id WHERE c.whatsapp_phone=_phone AND o.first_login_at IS NULL AND o.invited_at IS NOT NULL AND o.invitation_message_id IS NOT NULL AND o.imported_license_number IS NOT NULL;
 IF NOT FOUND OR EXISTS(SELECT 1 FROM public.demo_view_accounts WHERE user_id=b.user_id) OR EXISTS(SELECT 1 FROM public.user_roles WHERE user_id=b.user_id AND role::text IN ('super_admin','developer','marketing_company')) THEN RETURN NULL; END IF;
 INSERT INTO public.broker_outreach_journeys(broker_id,workspace_owner_id,created_by,enabled,message_consent_at,consent_note,outreach_channel,outreach_message_id) VALUES(b.user_id,b.user_id,b.created_by,true,clock_timestamp(),'Customer initiated WhatsApp reply: '||left(_message,300),'whatsapp',b.invitation_message_id) ON CONFLICT(broker_id) DO NOTHING;
 SELECT * INTO j FROM public.broker_outreach_journeys WHERE broker_id=b.user_id;
 IF NOT j.enabled OR j.opted_out_at IS NOT NULL THEN RETURN NULL; END IF;
 RETURN to_jsonb(j);
END $$;
REVOKE ALL ON FUNCTION public.prepare_invited_broker_reply(text,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.prepare_invited_broker_reply(text,text) TO service_role;
CREATE OR REPLACE FUNCTION public.accept_invited_broker_demo(_broker uuid,_phone text,_message text,_text text,_reply_to text) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE j public.broker_outreach_journeys;
BEGIN
 IF auth.role() IS DISTINCT FROM 'service_role' THEN RAISE EXCEPTION 'forbidden' USING ERRCODE='42501'; END IF;
 IF trim(_text) !~ '^(כן|כן בבקשה|אשמח|אשמח לשיחה|תתקשרי|התקשרי אליי|כן תתקשרי|אפשר להתקשר|אפשר להתקשר עכשיו)[.!?]*$' THEN RETURN false; END IF;
 SELECT * INTO j FROM public.broker_outreach_journeys WHERE broker_id=_broker FOR UPDATE;
 IF NOT FOUND OR NOT j.enabled OR j.opted_out_at IS NOT NULL OR j.cancel_requested_at IS NOT NULL OR j.voice_status NOT IN ('accepted','sent','delivered','read') OR j.voice_message_id IS NULL OR j.interested_at IS NULL OR j.interested_at < clock_timestamp()-interval '24 hours' OR j.call_provider_id IS NOT NULL OR j.call_status IN ('pending','scheduling','blocked','completed') THEN RETURN false; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.admin_broker_onboarding WHERE user_id=_broker AND first_login_at IS NULL AND invited_at IS NOT NULL) THEN RETURN false; END IF;
 IF (SELECT count(*) FROM public.broker_whatsapp_contacts WHERE whatsapp_phone=_phone)<>1 OR NOT EXISTS(SELECT 1 FROM public.broker_whatsapp_contacts WHERE broker_id=_broker AND workspace_owner_id=_broker AND whatsapp_phone=_phone) THEN RETURN false; END IF;
 IF _reply_to IS NOT NULL AND _reply_to<>j.voice_message_id THEN RETURN false; END IF;
 IF EXISTS(SELECT 1 FROM public.broker_outreach_events WHERE event_key='invited-call-consent:'||_message) THEN RETURN false; END IF;
 INSERT INTO public.broker_outreach_events(broker_id,workspace_owner_id,event_key,kind,detail) VALUES(_broker,_broker,'invited-call-consent:'||_message,'invited_demo_consent',jsonb_build_object('phone',_phone,'text',_text,'voice_message_id',j.voice_message_id));
 UPDATE public.broker_outreach_journeys SET call_consent_at=clock_timestamp(),stage='invited_demo',call_due_at=clock_timestamp(),call_status='pending',call_provider='elevenlabs',last_error=NULL,updated_at=clock_timestamp() WHERE broker_id=_broker;
 RETURN true;
END $$;
REVOKE ALL ON FUNCTION public.accept_invited_broker_demo(uuid,text,text,text,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.accept_invited_broker_demo(uuid,text,text,text,text) TO service_role;
CREATE OR REPLACE FUNCTION public.invited_broker_call_phone(_broker uuid) RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
 SELECT e.detail->>'phone' FROM public.broker_outreach_events e JOIN public.broker_outreach_journeys j ON j.broker_id=e.broker_id AND j.stage='invited_demo' AND j.enabled AND j.opted_out_at IS NULL AND j.cancel_requested_at IS NULL AND j.call_consent_at IS NOT NULL JOIN public.broker_whatsapp_contacts c ON c.broker_id=j.broker_id AND c.workspace_owner_id=j.broker_id AND c.whatsapp_phone=e.detail->>'phone' WHERE e.broker_id=_broker AND e.kind='invited_demo_consent' AND e.created_at>clock_timestamp()-interval '24 hours' AND (SELECT count(*) FROM public.broker_whatsapp_contacts WHERE whatsapp_phone=c.whatsapp_phone)=1 ORDER BY e.created_at DESC LIMIT 1
$$;
REVOKE ALL ON FUNCTION public.invited_broker_call_phone(uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.invited_broker_call_phone(uuid) TO service_role;
CREATE OR REPLACE FUNCTION public.claim_rita_broker_demo(_broker uuid) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE j public.broker_outreach_journeys; call_phone text;
BEGIN
 IF auth.role() IS DISTINCT FROM 'service_role' THEN RAISE EXCEPTION 'forbidden' USING ERRCODE='42501'; END IF;
 SELECT * INTO j FROM public.broker_outreach_journeys WHERE broker_id=_broker FOR UPDATE;
 IF NOT FOUND THEN RETURN NULL; END IF;
 call_phone:=CASE WHEN j.stage='invited_demo' THEN public.invited_broker_call_phone(_broker) ELSE j.otp_verified_phone END;
 IF NOT j.enabled OR j.call_consent_at IS NULL OR j.interested_at IS NULL OR j.opted_out_at IS NOT NULL OR j.cancel_requested_at IS NOT NULL OR call_phone IS NULL OR j.call_due_at IS NULL OR j.call_due_at > clock_timestamp() OR j.call_status <> 'pending' OR j.call_provider <> 'elevenlabs' OR j.call_provider_id IS NOT NULL THEN RETURN NULL; END IF;
 IF j.call_due_at < clock_timestamp()-interval '90 seconds' THEN UPDATE public.broker_outreach_journeys SET call_status='blocked',last_error='חלון השיחה חלף; נדרש אישור חדש' WHERE broker_id=_broker; RETURN NULL; END IF;
 UPDATE public.broker_outreach_journeys SET call_status='scheduling' WHERE broker_id=_broker;
 RETURN to_jsonb(j)||jsonb_build_object('call_phone',call_phone);
END $$;
REVOKE ALL ON FUNCTION public.claim_rita_broker_demo(uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.claim_rita_broker_demo(uuid) TO service_role;
CREATE OR REPLACE FUNCTION public.activate_broker_outreach_login(_broker uuid) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE j public.broker_outreach_journeys; recipient record; broker_name text; preserve_call boolean;
BEGIN
 IF auth.role() IS DISTINCT FROM 'service_role' THEN RAISE EXCEPTION 'forbidden' USING ERRCODE='42501'; END IF;
 SELECT * INTO j FROM public.broker_outreach_journeys WHERE broker_id=_broker FOR UPDATE;
 IF NOT FOUND OR NOT j.enabled OR j.first_otp_login_at IS NOT NULL OR j.otp_verified_at IS NULL OR j.otp_verified_at<now()-interval '15 minutes' OR j.opted_out_at IS NOT NULL OR NOT EXISTS(SELECT 1 FROM public.admin_broker_onboarding WHERE user_id=_broker AND first_login_at IS NOT NULL) OR EXISTS(SELECT 1 FROM public.demo_view_accounts WHERE user_id=_broker) THEN RETURN NULL; END IF;
 preserve_call:=j.stage='invited_demo' OR j.call_provider_id IS NOT NULL;
 UPDATE public.broker_outreach_journeys SET first_otp_login_at=now(),call_due_at=CASE WHEN preserve_call THEN j.call_due_at WHEN j.call_consent_at IS NOT NULL AND j.interested_at IS NOT NULL THEN now()+interval '60 seconds' END,call_status=CASE WHEN preserve_call THEN j.call_status WHEN j.call_consent_at IS NOT NULL AND j.interested_at IS NOT NULL THEN 'ready_to_schedule' ELSE 'consent_required' END,stage=CASE WHEN preserve_call THEN j.stage ELSE 'first_login' END,updated_at=now() WHERE broker_id=_broker RETURNING * INTO j;
 SELECT full_name INTO broker_name FROM public.profiles WHERE id=_broker;
 FOR recipient IN SELECT user_id FROM public.user_roles WHERE role='super_admin' LOOP
 INSERT INTO public.notifications(user_id,event_type,title,body,deep_link,channel,delivered) VALUES(recipient.user_id,'broker_first_otp_login','כניסה ראשונה של מתווך',COALESCE(broker_name,'מתווך')||' נכנס לחשבון בפעם הראשונה. אפשר לפתוח את החשבון ולנהל את שיחת ההדגמה.','/super-admin/broker/'||_broker::text,'in_app',true);
 END LOOP;
 INSERT INTO public.broker_outreach_events(broker_id,workspace_owner_id,event_key,kind) VALUES(_broker,_broker,'first-otp-login:'||_broker::text,'first_otp_login') ON CONFLICT(event_key) DO NOTHING;
 RETURN to_jsonb(j);
END $$;
REVOKE ALL ON FUNCTION public.activate_broker_outreach_login(uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.activate_broker_outreach_login(uuid) TO service_role;