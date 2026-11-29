DO $$ DECLARE definition text; BEGIN
 SELECT pg_get_functiondef('public.enqueue_personal_wa_campaign(uuid,text,uuid,text,jsonb,text,boolean)'::regprocedure) INTO definition;
 IF position('''outreach'',_owner,_owner,''cloud''' IN definition)=0 THEN RAISE EXCEPTION 'Unexpected enqueue definition'; END IF;
 EXECUTE replace(definition,'''outreach'',_owner,_owner,''cloud''','''outreach'',_owner,_owner,''personal_green''');
END $$;
CREATE OR REPLACE FUNCTION public.finish_personal_wa_job(_job uuid,_claim text,_provider_id text,_error text) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE q public.campaign_activity_queue; instance_key text;
BEGIN
 SELECT wa_instance_id INTO instance_key FROM public.campaign_activity_queue WHERE id=_job;
 IF instance_key IS NULL THEN RETURN false; END IF;
 PERFORM 1 FROM public.personal_whatsapp_campaign_limits WHERE instance_id=instance_key FOR UPDATE;
 SELECT * INTO q FROM public.campaign_activity_queue WHERE id=_job AND wa_instance_id=instance_key AND status='processing' AND claimed_by=_claim FOR UPDATE;
 IF NOT FOUND THEN RETURN false; END IF;
 IF nullif(_provider_id,'') IS NOT NULL AND nullif(_error,'') IS NULL THEN
 UPDATE public.campaign_activity_queue SET status='completed',publication_status='published',completed_at=now(),payload=payload||jsonb_build_object('provider_message_id',_provider_id,'provider_accepted',true),last_error=NULL WHERE id=_job;
 UPDATE public.personal_whatsapp_campaign_limits SET next_send_at=greatest(next_send_at,clock_timestamp()+make_interval(secs=>120+floor(random()*181)::integer)),updated_at=now() WHERE instance_id=instance_key;
 ELSE
 UPDATE public.campaign_activity_queue SET status='failed',last_error=left(coalesce(nullif(_error,''),'uncertain_delivery_review'),300) WHERE id=_job;
 UPDATE public.personal_whatsapp_campaign_limits SET paused=true,pause_reason=left(coalesce(nullif(_error,''),'uncertain_delivery_review'),300),updated_at=now() WHERE instance_id=instance_key;
 END IF;
 RETURN true;
END $$;
REVOKE ALL ON FUNCTION public.finish_personal_wa_job(uuid,text,text,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.finish_personal_wa_job(uuid,text,text,text) TO service_role;