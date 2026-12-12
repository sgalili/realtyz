CREATE OR REPLACE FUNCTION public.claim_personal_wa_batch_job(_owner uuid,_instance text,_batch uuid) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE s public.personal_whatsapp_campaign_limits; q public.campaign_activity_queue; today date:=(now() AT TIME ZONE 'Asia/Jerusalem')::date;
BEGIN
 IF auth.role() IS DISTINCT FROM 'service_role' THEN RAISE EXCEPTION 'forbidden'; END IF;
 SELECT * INTO s FROM public.personal_whatsapp_campaign_limits WHERE instance_id=_instance AND workspace_owner_id=_owner FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'personal_account_unavailable'; END IF;
 IF s.paused THEN RAISE EXCEPTION 'personal_campaign_paused'; END IF;
 IF s.next_send_at>now() THEN RETURN NULL; END IF;
 IF EXISTS(SELECT 1 FROM public.campaign_activity_queue WHERE wa_instance_id=_instance AND status='processing') THEN RAISE EXCEPTION 'personal_send_in_progress'; END IF;
 IF s.day<>today THEN UPDATE public.personal_whatsapp_campaign_limits SET day=today,attempts=0,status_attempts=0 WHERE instance_id=_instance RETURNING * INTO s; END IF;
 SELECT * INTO q FROM public.campaign_activity_queue WHERE workspace_owner_id=_owner AND wa_instance_id=_instance AND payload->>'wa_batch'=_batch::text AND status='pending' AND scheduled_for<=now() ORDER BY scheduled_for,id LIMIT 1 FOR UPDATE;
 IF NOT FOUND THEN RETURN NULL; END IF;
 IF s.attempts>=100 OR (q.payload->>'wa_kind'='status' AND s.status_attempts>=3) THEN RAISE EXCEPTION 'personal_daily_limit'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.workspace_whatsapp_settings w WHERE w.workspace_owner_id=_owner AND w.green_api_instance_id=_instance AND w.connection_type='qr_session' AND w.qr_status='connected') AND NOT EXISTS(SELECT 1 FROM public.personal_whatsapp_accounts a WHERE a.workspace_owner_id=_owner AND a.green_api_instance_id=_instance AND a.qr_status='connected') THEN RAISE EXCEPTION 'personal_connection_changed'; END IF;
 IF NOT public.personal_wa_access(_owner,_instance,true) THEN RAISE EXCEPTION 'personal_access_expired'; END IF;
 UPDATE public.personal_whatsapp_campaign_limits SET attempts=attempts+1,status_attempts=status_attempts+(CASE WHEN q.payload->>'wa_kind'='status' THEN 1 ELSE 0 END),next_send_at=now()+make_interval(secs=>20+floor(random()*41)::integer),updated_at=now() WHERE instance_id=_instance;
 UPDATE public.campaign_activity_queue SET status='processing',processed_at=now(),attempts=attempts+1,claimed_by=gen_random_uuid(),claim_expires_at=now()+interval '2 minutes',payload=payload||jsonb_build_object('immediate_requested',true) WHERE id=q.id RETURNING * INTO q;
 RETURN to_jsonb(q);
END $$;
REVOKE ALL ON FUNCTION public.claim_personal_wa_batch_job(uuid,text,uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.claim_personal_wa_batch_job(uuid,text,uuid) TO service_role;