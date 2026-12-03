CREATE OR REPLACE FUNCTION public.enqueue_personal_wa_campaign(_owner uuid, _instance text, _batch uuid, _kind text, _targets jsonb, _message text, _ack boolean)
 RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE s public.personal_whatsapp_campaign_limits; slot timestamptz; target jsonb; job uuid; ids jsonb:='[]'; n integer; existing jsonb;
BEGIN
 IF NOT coalesce(_ack,false) OR _kind NOT IN ('group','status','contact') OR length(trim(_message))=0 OR length(_message)>(CASE WHEN _kind='status' THEN 500 ELSE 4000 END) THEN RAISE EXCEPTION 'Invalid campaign or missing risk acknowledgement'; END IF;
 IF jsonb_typeof(_targets)<>'array' THEN RAISE EXCEPTION 'Invalid targets'; END IF;
 n:=jsonb_array_length(_targets);
 IF n<1 OR n>10 OR (_kind='status' AND n<>1) THEN RAISE EXCEPTION 'Maximum 10 targets per launch'; END IF;
 IF EXISTS (SELECT 1 FROM jsonb_array_elements(_targets) t WHERE (_kind='group' AND (t->>'id' IS NULL OR t->>'id' !~ '^[0-9-]+@g[.]us$')) OR (_kind='contact' AND (t->>'id' IS NULL OR t->>'id' !~ '^972[0-9]{8,9}@c[.]us$')) OR (_kind='status' AND t->>'id' IS DISTINCT FROM 'status')) OR (SELECT count(DISTINCT t->>'id') FROM jsonb_array_elements(_targets)t)<>n THEN RAISE EXCEPTION 'Invalid or duplicate targets'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.workspace_whatsapp_settings w WHERE w.workspace_owner_id=_owner AND w.connection_type='qr_session' AND w.qr_status='connected' AND w.green_api_instance_id=_instance AND coalesce(w.green_api_token,'')<>'') OR EXISTS(SELECT 1 FROM public.workspace_whatsapp_settings w WHERE w.green_api_instance_id=_instance AND w.workspace_owner_id<>_owner) THEN RAISE EXCEPTION 'Use your own connected personal WhatsApp'; END IF;
 INSERT INTO public.personal_whatsapp_campaign_limits(instance_id,workspace_owner_id) VALUES(_instance,_owner) ON CONFLICT DO NOTHING;
 SELECT * INTO s FROM public.personal_whatsapp_campaign_limits WHERE instance_id=_instance FOR UPDATE;
 IF s.workspace_owner_id<>_owner THEN RAISE EXCEPTION 'Connection belongs to another workspace'; END IF;
 SELECT jsonb_agg(id ORDER BY scheduled_for) INTO existing FROM public.campaign_activity_queue WHERE wa_instance_id=_instance AND payload->>'wa_batch'=_batch::text;
 IF existing IS NOT NULL THEN RETURN jsonb_build_object('ids',existing,'duplicate',true); END IF;
 IF s.paused THEN RAISE EXCEPTION 'Personal WhatsApp campaigns are paused'; END IF;
 IF (SELECT count(*) FROM public.campaign_activity_queue WHERE wa_instance_id=_instance AND status IN ('pending','processing'))+n>20 THEN RAISE EXCEPTION 'Maximum 20 queued targets'; END IF;
 slot:=greatest(now(),s.next_batch_at,s.next_send_at);
 FOR target IN SELECT value FROM jsonb_array_elements(_targets) LOOP
 INSERT INTO public.campaign_activity_queue(activity_type,workspace_owner_id,created_by,runner,target_ref,target_label,payload,scheduled_for,wa_instance_id,wa_risk_acknowledged_at) VALUES('outreach',_owner,_owner,'personal_green',target->>'id',left(coalesce(target->>'name','סטורי'),200),jsonb_build_object('wa_kind',_kind,'wa_batch',_batch,'body',_message,'risk_version','personal-wa-v1'),slot,_instance,now()) RETURNING id INTO job;
 ids:=ids||jsonb_build_array(job); slot:=slot+make_interval(secs=>120+floor(random()*181)::integer);
 END LOOP;
 UPDATE public.personal_whatsapp_campaign_limits SET next_batch_at=slot+interval '30 minutes',updated_at=now() WHERE instance_id=_instance;
 RETURN jsonb_build_object('ids',ids,'duplicate',false);
END $function$;