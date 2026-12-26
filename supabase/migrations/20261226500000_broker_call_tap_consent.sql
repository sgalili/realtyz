-- The "איך אני נשמעת? 📞" button under the call offer now dials, like a typed yes (it was refused and the broker got no answer).
CREATE OR REPLACE FUNCTION public.accept_invited_broker_demo(_broker uuid, _phone text, _message text, _text text, _reply_to text)
 RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE j public.broker_outreach_journeys; offer_id text; alternative boolean;
BEGIN
 IF auth.role() IS DISTINCT FROM 'service_role' THEN RAISE EXCEPTION 'forbidden' USING ERRCODE='42501'; END IF;
 -- The one tap call button is a clear yes to the call, like a typed yes.
 IF trim(_text) !~ '^(כן|כן בבקשה|אשמח|אשמח לשיחה|תתקשרי|התקשרי אליי|כן תתקשרי|אפשר להתקשר|אפשר להתקשר עכשיו|יאללה|בטח|כן, בטח|תתקשרי אליי|תתקשרי עכשיו)[.!?]*$' AND trim(_text) <> 'איך אני נשמעת? 📞' THEN RETURN false; END IF;
 SELECT * INTO j FROM public.broker_outreach_journeys WHERE broker_id=_broker FOR UPDATE;
 IF NOT FOUND OR NOT j.enabled OR j.opted_out_at IS NOT NULL OR j.cancel_requested_at IS NOT NULL OR j.interested_at IS NULL OR j.interested_at < clock_timestamp()-interval '24 hours' OR j.call_provider_id IS NOT NULL
    OR (j.call_status IN ('pending','scheduling','blocked','completed') AND NOT (j.stage='link_nudge' AND j.call_status='pending')) THEN RETURN false; END IF;
 SELECT provider_message_id INTO offer_id FROM public.rita_ordered_whatsapp_sends WHERE flow_key='broker-call-offer:'||_broker::text||':'||j.outreach_message_id AND step='text' AND workspace_owner_id=j.created_by AND phone=_phone AND status='accepted' AND created_at>clock_timestamp()-interval '24 hours';
 alternative:=offer_id IS NOT NULL AND EXISTS(SELECT 1 FROM public.broker_outreach_events WHERE broker_id=_broker AND workspace_owner_id=_broker AND kind='voice_declined' AND created_at>clock_timestamp()-interval '24 hours' AND created_at>=j.interested_at);
 IF NOT alternative AND (j.voice_status NOT IN ('accepted','sent','delivered','read') OR j.voice_message_id IS NULL) THEN RETURN false; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.admin_broker_onboarding WHERE user_id=_broker AND (first_login_at IS NULL OR EXISTS(SELECT 1 FROM public.platform_system_settings WHERE id=true AND platform_mode='brokers_only')) AND COALESCE(invited_at,email_invited_at) IS NOT NULL) THEN RETURN false; END IF;
 IF (SELECT count(*) FROM public.broker_whatsapp_contacts WHERE whatsapp_phone=_phone)<>1 OR NOT EXISTS(SELECT 1 FROM public.broker_whatsapp_contacts WHERE broker_id=_broker AND workspace_owner_id=_broker AND whatsapp_phone=_phone) THEN RETURN false; END IF;
 IF alternative THEN
   IF _reply_to IS DISTINCT FROM offer_id THEN RETURN false; END IF;
 ELSIF _reply_to IS NOT NULL AND _reply_to IS DISTINCT FROM j.voice_message_id AND _reply_to IS DISTINCT FROM offer_id AND NOT EXISTS(SELECT 1 FROM public.broker_outreach_events WHERE broker_id=_broker AND workspace_owner_id=_broker AND kind='login_link_accepted' AND detail->>'message_id'=_reply_to) THEN RETURN false;
 END IF;
 IF EXISTS(SELECT 1 FROM public.broker_outreach_events WHERE event_key='invited-call-consent:'||_message) THEN RETURN false; END IF;
 INSERT INTO public.broker_outreach_events(broker_id,workspace_owner_id,event_key,kind,detail) VALUES(_broker,_broker,'invited-call-consent:'||_message,'invited_demo_consent',jsonb_build_object('phone',_phone,'text',_text,'voice_message_id',j.voice_message_id,'call_offer_message_id',offer_id,'recording_declined',alternative));
 UPDATE public.broker_outreach_journeys SET call_consent_at=clock_timestamp(),stage='invited_demo',call_due_at=clock_timestamp(),call_status='pending',call_provider='elevenlabs',last_error=NULL,updated_at=clock_timestamp() WHERE broker_id=_broker;
 RETURN true;
END $function$;

NOTIFY pgrst, 'reload schema';
INSERT INTO public.deploy_migrations_applied(name) VALUES ('20261226500000_broker_call_tap_consent') ON CONFLICT DO NOTHING;
