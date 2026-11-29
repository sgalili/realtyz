ALTER TABLE public.campaign_activity_queue ADD COLUMN wa_instance_id text;
ALTER TABLE public.campaign_activity_queue ADD COLUMN wa_risk_acknowledged_at timestamptz;
CREATE INDEX caq_wa_due_idx ON public.campaign_activity_queue(scheduled_for,wa_instance_id) WHERE wa_instance_id IS NOT NULL AND status='pending';
CREATE TABLE public.personal_whatsapp_campaign_limits (instance_id text PRIMARY KEY,workspace_owner_id uuid NOT NULL REFERENCES public.profiles(id),day date NOT NULL DEFAULT (now() AT TIME ZONE 'Asia/Jerusalem')::date,attempts integer NOT NULL DEFAULT 0,status_attempts integer NOT NULL DEFAULT 0,next_send_at timestamptz NOT NULL DEFAULT now(),next_batch_at timestamptz NOT NULL DEFAULT now(),paused boolean NOT NULL DEFAULT false,pause_reason text,updated_at timestamptz NOT NULL DEFAULT now());
GRANT SELECT ON public.personal_whatsapp_campaign_limits TO authenticated;
GRANT ALL ON public.personal_whatsapp_campaign_limits TO service_role;
ALTER TABLE public.personal_whatsapp_campaign_limits ENABLE ROW LEVEL SECURITY;
CREATE POLICY personal_wa_owner_read ON public.personal_whatsapp_campaign_limits FOR SELECT TO authenticated USING (workspace_owner_id=(SELECT auth.uid()) AND public.ws_current_access(workspace_owner_id));
CREATE INDEX personal_wa_owner_idx ON public.personal_whatsapp_campaign_limits(workspace_owner_id);
CREATE OR REPLACE FUNCTION public.guard_personal_wa_queue() RETURNS trigger LANGUAGE plpgsql SET search_path=public AS $$ BEGIN
 IF (TG_OP<>'INSERT' AND OLD.wa_instance_id IS NOT NULL) OR (TG_OP<>'DELETE' AND NEW.wa_instance_id IS NOT NULL) THEN
 IF coalesce(auth.role(),'')<>'service_role' THEN RAISE EXCEPTION 'Personal WhatsApp jobs are server controlled'; END IF; END IF;
 IF TG_OP='DELETE' THEN RETURN OLD; END IF;
 IF NEW.wa_instance_id IS NOT NULL AND (NEW.activity_type<>'outreach' OR NEW.wa_risk_acknowledged_at IS NULL OR NEW.payload->>'wa_kind' NOT IN ('group','status') OR NEW.payload->>'wa_kind' IS NULL) THEN RAISE EXCEPTION 'Invalid personal WhatsApp job'; END IF; RETURN NEW; END $$;
CREATE TRIGGER guard_personal_wa_queue BEFORE INSERT OR UPDATE OR DELETE ON public.campaign_activity_queue FOR EACH ROW EXECUTE FUNCTION public.guard_personal_wa_queue();
CREATE OR REPLACE FUNCTION public.enqueue_personal_wa_campaign(_owner uuid,_instance text,_batch uuid,_kind text,_targets jsonb,_message text,_ack boolean) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE s public.personal_whatsapp_campaign_limits; slot timestamptz; target jsonb; job uuid; ids jsonb:='[]'; n integer; existing jsonb;
BEGIN
 IF NOT coalesce(_ack,false) OR _kind NOT IN ('group','status') OR length(trim(_message))=0 OR length(_message)>(CASE WHEN _kind='status' THEN 500 ELSE 4000 END) THEN RAISE EXCEPTION 'Invalid campaign or missing risk acknowledgement'; END IF;
 IF jsonb_typeof(_targets)<>'array' THEN RAISE EXCEPTION 'Invalid targets'; END IF;
 n:=jsonb_array_length(_targets);
 IF n<1 OR n>10 OR (_kind='status' AND n<>1) THEN RAISE EXCEPTION 'Maximum 10 targets per launch'; END IF;
 IF EXISTS (SELECT 1 FROM jsonb_array_elements(_targets) t WHERE (_kind='group' AND (t->>'id' IS NULL OR t->>'id' !~ '^[0-9-]+@g[.]us$')) OR (_kind='status' AND t->>'id' IS DISTINCT FROM 'status')) OR (SELECT count(DISTINCT t->>'id') FROM jsonb_array_elements(_targets)t)<>n THEN RAISE EXCEPTION 'Invalid or duplicate targets'; END IF;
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
 INSERT INTO public.campaign_activity_queue(activity_type,workspace_owner_id,created_by,runner,target_ref,target_label,payload,scheduled_for,wa_instance_id,wa_risk_acknowledged_at) VALUES('outreach',_owner,_owner,'cloud',target->>'id',left(coalesce(target->>'name','סטורי'),200),jsonb_build_object('wa_kind',_kind,'wa_batch',_batch,'body',_message,'risk_version','personal-wa-v1'),slot,_instance,now()) RETURNING id INTO job;
 ids:=ids||jsonb_build_array(job); slot:=slot+make_interval(secs=>120+floor(random()*181)::integer);
 END LOOP;
 UPDATE public.personal_whatsapp_campaign_limits SET next_batch_at=slot+interval '30 minutes',updated_at=now() WHERE instance_id=_instance;
 RETURN jsonb_build_object('ids',ids,'duplicate',false);
END $$;
REVOKE ALL ON FUNCTION public.enqueue_personal_wa_campaign(uuid,text,uuid,text,jsonb,text,boolean) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.enqueue_personal_wa_campaign(uuid,text,uuid,text,jsonb,text,boolean) TO service_role;
CREATE OR REPLACE FUNCTION public.claim_personal_wa_job(_instance text) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE s public.personal_whatsapp_campaign_limits; q public.campaign_activity_queue; today date:=(now() AT TIME ZONE 'Asia/Jerusalem')::date; next_day timestamptz;
BEGIN
 SELECT * INTO s FROM public.personal_whatsapp_campaign_limits WHERE instance_id=_instance FOR UPDATE;
 IF NOT FOUND OR s.paused OR s.next_send_at>now() THEN RETURN NULL; END IF;
 IF EXISTS(SELECT 1 FROM public.campaign_activity_queue WHERE wa_instance_id=_instance AND status='processing') THEN UPDATE public.personal_whatsapp_campaign_limits SET paused=true,pause_reason='uncertain_delivery_review',updated_at=now() WHERE instance_id=_instance; RETURN NULL; END IF;
 IF s.day<>today THEN UPDATE public.personal_whatsapp_campaign_limits SET day=today,attempts=0,status_attempts=0 WHERE instance_id=_instance RETURNING * INTO s; END IF;
 SELECT * INTO q FROM public.campaign_activity_queue WHERE wa_instance_id=_instance AND status='pending' AND scheduled_for<=now() ORDER BY scheduled_for,id LIMIT 1 FOR UPDATE;
 IF NOT FOUND THEN RETURN NULL; END IF;
 IF s.attempts>=20 OR (q.payload->>'wa_kind'='status' AND s.status_attempts>=3) THEN
 next_day:=((today+1)::timestamp+interval '9 hours') AT TIME ZONE 'Asia/Jerusalem';
 UPDATE public.campaign_activity_queue SET scheduled_for=greatest(scheduled_for,next_day) WHERE wa_instance_id=_instance AND status='pending' AND (s.attempts>=20 OR payload->>'wa_kind'='status'); RETURN NULL; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.workspace_whatsapp_settings w WHERE w.workspace_owner_id=q.workspace_owner_id AND w.green_api_instance_id=_instance AND w.connection_type='qr_session' AND w.qr_status='connected') THEN UPDATE public.personal_whatsapp_campaign_limits SET paused=true,pause_reason='connection_changed',updated_at=now() WHERE instance_id=_instance; RETURN NULL; END IF;
 UPDATE public.personal_whatsapp_campaign_limits SET attempts=attempts+1,status_attempts=status_attempts+(CASE WHEN q.payload->>'wa_kind'='status' THEN 1 ELSE 0 END),next_send_at=now()+make_interval(secs=>120+floor(random()*181)::integer),updated_at=now() WHERE instance_id=_instance;
 UPDATE public.campaign_activity_queue SET status='processing',processed_at=now(),attempts=attempts+1,claimed_by=gen_random_uuid()::text,claim_expires_at=now()+interval '2 minutes' WHERE id=q.id RETURNING * INTO q;
 RETURN to_jsonb(q);
END $$;
REVOKE ALL ON FUNCTION public.claim_personal_wa_job(text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.claim_personal_wa_job(text) TO service_role;
CREATE OR REPLACE FUNCTION public.finish_personal_wa_job(_job uuid,_claim text,_provider_id text,_error text) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE q public.campaign_activity_queue;
BEGIN
 SELECT * INTO q FROM public.campaign_activity_queue WHERE id=_job AND wa_instance_id IS NOT NULL AND status='processing' AND claimed_by=_claim FOR UPDATE;
 IF NOT FOUND THEN RETURN false; END IF;
 IF nullif(_provider_id,'') IS NOT NULL AND _error IS NULL THEN UPDATE public.campaign_activity_queue SET status='completed',publication_status='published',completed_at=now(),payload=payload||jsonb_build_object('provider_message_id',_provider_id,'provider_accepted',true),last_error=NULL WHERE id=_job;
 ELSE UPDATE public.campaign_activity_queue SET status='failed',last_error=left(coalesce(_error,'uncertain_delivery_review'),300) WHERE id=_job; UPDATE public.personal_whatsapp_campaign_limits SET paused=true,pause_reason=left(coalesce(_error,'uncertain_delivery_review'),300),updated_at=now() WHERE instance_id=q.wa_instance_id; END IF;
 RETURN true;
END $$;
REVOKE ALL ON FUNCTION public.finish_personal_wa_job(uuid,text,text,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.finish_personal_wa_job(uuid,text,text,text) TO service_role;