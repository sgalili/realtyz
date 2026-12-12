CREATE OR REPLACE FUNCTION public.finish_personal_wa_job(_job uuid,_claim text,_provider_id text,_error text) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE q public.campaign_activity_queue; instance_key text; retries integer; cooldown timestamptz;
BEGIN
 IF auth.role() IS DISTINCT FROM 'service_role' THEN RAISE EXCEPTION 'forbidden'; END IF;
 SELECT wa_instance_id INTO instance_key FROM public.campaign_activity_queue WHERE id=_job;
 IF instance_key IS NULL THEN RETURN false; END IF;
 PERFORM 1 FROM public.personal_whatsapp_campaign_limits WHERE instance_id=instance_key FOR UPDATE;
 SELECT * INTO q FROM public.campaign_activity_queue WHERE id=_job AND wa_instance_id=instance_key AND status='processing' AND claimed_by::text=_claim FOR UPDATE;
 IF NOT FOUND THEN RETURN false; END IF;
 IF nullif(_provider_id,'') IS NOT NULL AND nullif(_error,'') IS NULL THEN
  UPDATE public.campaign_activity_queue SET status='completed',publication_status='published',completed_at=now(),payload=payload||jsonb_build_object('provider_message_id',_provider_id,'provider_accepted',true),last_error=NULL WHERE id=_job;
  UPDATE public.personal_whatsapp_campaign_limits SET next_send_at=greatest(next_send_at,clock_timestamp()+make_interval(secs=>20+floor(random()*41)::integer)),updated_at=now() WHERE instance_id=instance_key;
 ELSE
  retries:=coalesce((q.payload->>'throttle_retries')::integer,0);
  IF nullif(_provider_id,'') IS NULL AND _error LIKE '%(provider_rate_limit)%' AND retries<3 THEN
   cooldown:=clock_timestamp()+make_interval(secs=>60*(retries+1));
   UPDATE public.campaign_activity_queue SET status='pending',scheduled_for=greatest(scheduled_for,cooldown),claimed_by=NULL,claim_expires_at=NULL,last_error=left(_error,300),payload=payload||jsonb_build_object('throttle_retries',retries+1) WHERE id=_job;
   UPDATE public.personal_whatsapp_campaign_limits SET next_send_at=greatest(next_send_at,cooldown),updated_at=now() WHERE instance_id=instance_key;
  ELSE
   UPDATE public.campaign_activity_queue SET status='failed',last_error=left(coalesce(nullif(_error,''),'uncertain_delivery_review'),300) WHERE id=_job;
   UPDATE public.personal_whatsapp_campaign_limits SET paused=true,pause_reason=left(coalesce(nullif(_error,''),'uncertain_delivery_review'),300),updated_at=now() WHERE instance_id=instance_key;
  END IF;
 END IF;
 RETURN true;
END $$;
REVOKE ALL ON FUNCTION public.finish_personal_wa_job(uuid,text,text,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.finish_personal_wa_job(uuid,text,text,text) TO service_role;
CREATE OR REPLACE FUNCTION public.start_personal_wa_batch_now(_owner uuid,_instance text,_batch uuid) RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE n integer;
BEGIN
 IF auth.role() IS DISTINCT FROM 'service_role' THEN RAISE EXCEPTION 'forbidden'; END IF;
 UPDATE public.campaign_activity_queue SET scheduled_for=now() WHERE workspace_owner_id=_owner AND wa_instance_id=_instance AND payload->>'wa_batch'=_batch::text AND status='pending';
 GET DIAGNOSTICS n=ROW_COUNT;
 RETURN n;
END $$;
REVOKE ALL ON FUNCTION public.start_personal_wa_batch_now(uuid,text,uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.start_personal_wa_batch_now(uuid,text,uuid) TO service_role;