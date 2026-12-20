-- Number re-check of the NEXT brokers in the WhatsApp invitation stack (up to 200 the same day),
-- and strict matching of each Yad2 reply to the exact request it answers.

-- 1. Re-check the next N brokers, in the exact order the stack will invite them (the caller passes that order).
-- Skips brokers verified in the last 7 days (Yad2 gave the number saved now) and brokers already in a running check.
CREATE OR REPLACE FUNCTION public.start_broker_wa_audit_next(_ids uuid[], _count int DEFAULT 30)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE me uuid := auth.uid(); run uuid := gen_random_uuid(); r record; jid uuid; saved text; n int := 0;
  want int := least(greatest(coalesce(_count,30),1),200); fresh int := 0; busy int := 0; unusable int := 0;
BEGIN
 IF NOT public.has_role(me,'super_admin') OR EXISTS(SELECT 1 FROM public.demo_view_accounts WHERE user_id=me) THEN RAISE EXCEPTION 'forbidden' USING ERRCODE='42501'; END IF;
 IF coalesce(array_length(_ids,1),0)=0 THEN RETURN jsonb_build_object('ok',true,'count',0,'asked',want); END IF;
 IF NOT EXISTS(SELECT 1 FROM public.broker_wa_scanner_settings WHERE id AND enabled AND NOT paused AND scanner_phone IS NOT NULL) THEN
  RETURN jsonb_build_object('ok',false,'error','scanner_not_active');
 END IF;
 FOR r IN
  SELECT q.id broker_id, q.ord, bc.whatsapp_phone, bc.source_url contact_source, p.phone profile_phone, l.id listing_id, l.source_url listing_url
  FROM unnest(_ids[1:5000]) WITH ORDINALITY q(id, ord)
  LEFT JOIN public.broker_whatsapp_contacts bc ON bc.broker_id=q.id AND bc.workspace_owner_id=q.id
  LEFT JOIN public.profiles p ON p.id=q.id
  LEFT JOIN LATERAL (
   SELECT li.id, li.source_url FROM public.listings li
   WHERE li.user_id=q.id AND li.workspace_owner_id=q.id AND li.source='yad2'
     AND li.source_url ~ '^https://www\.yad2\.co\.il/realestate/item/[a-zA-Z0-9]+(\?.*)?$'
     AND NOT EXISTS(SELECT 1 FROM public.broker_wa_scanner_jobs x WHERE x.broker_id=q.id AND x.listing_id=li.id)
   ORDER BY li.created_at DESC LIMIT 1) l ON true
  ORDER BY q.ord
 LOOP
  EXIT WHEN n >= want;
  saved := coalesce(r.whatsapp_phone, CASE
    WHEN regexp_replace(coalesce(r.profile_phone,''),'\D','','g') ~ '^05[0-9]{8}$' THEN '972'||substr(regexp_replace(r.profile_phone,'\D','','g'),2)
    WHEN regexp_replace(coalesce(r.profile_phone,''),'\D','','g') ~ '^9725[0-9]{8}$' THEN regexp_replace(r.profile_phone,'\D','','g') END);
  IF saved IS NOT NULL AND EXISTS(SELECT 1 FROM public.broker_wa_audit_samples s WHERE s.broker_id=r.broker_id AND s.found_phone=saved AND s.checked_at>now()-interval '7 days') THEN
   fresh := fresh+1; CONTINUE;
  END IF;
  IF EXISTS(SELECT 1 FROM public.broker_wa_scanner_jobs a WHERE a.broker_id=r.broker_id AND a.status IN('pending_source','reading_source','ready','sending','awaiting_reply')) THEN
   busy := busy+1; CONTINUE;
  END IF;
  IF saved IS NULL OR r.listing_id IS NULL OR NOT public.scanner_broker_eligible(r.broker_id, r.listing_id, me, r.listing_url) THEN
   unusable := unusable+1; CONTINUE;
  END IF;
  -- created_at keeps the stack order on the serial line (all rows of one call share now()).
  INSERT INTO public.broker_wa_scanner_jobs(broker_id,workspace_owner_id,listing_id,source_url,created_by,consent_at,verify_only,created_at,next_source_at)
   VALUES(r.broker_id,r.broker_id,r.listing_id,r.listing_url,me,now(),true,now()+make_interval(secs=>n*0.001),now()) ON CONFLICT DO NOTHING RETURNING id INTO jid;
  IF jid IS NOT NULL THEN
   INSERT INTO public.broker_wa_audit_samples(run_id,broker_id,saved_phone,saved_source,job_id,created_at)
    VALUES(run,r.broker_id,saved,CASE WHEN r.whatsapp_phone IS NULL THEN 'profile_phone' ELSE coalesce(r.contact_source,'yad2') END,jid,now()+make_interval(secs=>n*0.001));
   n := n+1;
  ELSE busy := busy+1;
  END IF;
  jid := NULL;
 END LOOP;
 INSERT INTO public.audit_logs(actor_id,action,target_table,target_id,details)
  VALUES(me,'super_admin.broker_wa_audit_next','broker_wa_audit_samples',run::text,jsonb_build_object('count',n,'asked',want,'fresh',fresh,'busy',busy,'unusable',unusable));
 RETURN jsonb_build_object('ok',true,'run_id',run,'count',n,'asked',want,'fresh',fresh,'busy',busy,'unusable',unusable);
END $$;
REVOKE ALL ON FUNCTION public.start_broker_wa_audit_next(uuid[], int) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.start_broker_wa_audit_next(uuid[], int) TO authenticated;

-- 2. Serial line, same day: the daily cap never stops verify-only requests, and an unanswered
-- verify-only request frees the line after 10 minutes (a later reply is discarded as late).
CREATE OR REPLACE FUNCTION public.reserve_broker_wa_scanner_send(_instance text, _phone text, _jitter integer)
 RETURNS SETOF broker_wa_scanner_jobs LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE s public.broker_wa_scanner_settings; j public.broker_wa_scanner_jobs; local_now timestamp; today date; over_cap boolean;
BEGIN
 IF auth.role() IS DISTINCT FROM 'service_role' THEN RAISE EXCEPTION 'forbidden' USING ERRCODE='42501'; END IF;
 SELECT * INTO s FROM public.broker_wa_scanner_settings WHERE id FOR UPDATE;
 IF NOT FOUND THEN RETURN; END IF;
 UPDATE public.broker_wa_scanner_jobs SET status='needs_manual',last_error=CASE WHEN status='sending' THEN 'send_outcome_unknown_no_resend' ELSE 'reply_timeout' END,updated_at=now() WHERE (status='sending' AND send_reserved_at<now()-interval '90 seconds') OR (status='awaiting_reply' AND reply_deadline<now());
 IF NOT s.enabled OR s.paused OR NOT s.connected OR NOT s.webhook_ready OR s.instance_id IS DISTINCT FROM _instance OR s.scanner_phone IS DISTINCT FROM _phone OR s.config_checked_at IS NULL OR s.config_checked_at<now()-interval '5 minutes' THEN RETURN; END IF;
 IF _jitter NOT BETWEEN s.jitter_min_seconds AND s.jitter_max_seconds THEN RAISE EXCEPTION 'invalid_jitter'; END IF;
 local_now:=now() AT TIME ZONE 'Asia/Jerusalem'; today:=local_now::date;
 IF s.next_send_at>now() THEN RETURN; END IF;
 IF s.budget_day IS DISTINCT FROM today THEN UPDATE public.broker_wa_scanner_settings SET budget_day=today,day_attempts=0 WHERE id; s.day_attempts:=0; END IF;
 over_cap := s.day_attempts>=s.daily_cap;
 -- One request in flight at a time on the line: a reply can only belong to a request we can name.
 IF EXISTS(SELECT 1 FROM public.broker_wa_scanner_jobs WHERE status IN('sending','awaiting_reply')) THEN RETURN; END IF;
 SELECT * INTO j FROM public.broker_wa_scanner_jobs WHERE status='ready' AND (NOT over_cap OR verify_only) ORDER BY queue_priority DESC,created_at,id LIMIT 1 FOR UPDATE SKIP LOCKED;
 IF NOT FOUND THEN RETURN; END IF;
 IF NOT public.scanner_broker_eligible(j.broker_id,j.listing_id,j.created_by,j.source_url) OR (NOT j.verify_only AND EXISTS(SELECT 1 FROM public.broker_whatsapp_contacts WHERE broker_id=j.broker_id)) THEN
  UPDATE public.broker_wa_scanner_jobs SET status='cancelled',last_error='ineligible_or_contact_saved',updated_at=now() WHERE id=j.id; RETURN;
 END IF;
 IF j.target_phone IS DISTINCT FROM '972559895695' OR length(j.prefilled_message) NOT BETWEEN 1 AND 4000 THEN
  UPDATE public.broker_wa_scanner_jobs SET status='needs_manual',last_error='invalid_prefilled_action',updated_at=now() WHERE id=j.id; RETURN;
 END IF;
 UPDATE public.broker_wa_scanner_settings SET day_attempts=day_attempts+1,next_send_at=now()+make_interval(secs=>_jitter),updated_at=now() WHERE id;
 RETURN QUERY UPDATE public.broker_wa_scanner_jobs SET status='sending',instance_id=_instance,scanner_phone=_phone,send_token=gen_random_uuid(),send_reserved_at=now(),
  reply_deadline=now()+CASE WHEN j.verify_only THEN interval '10 minutes' ELSE interval '2 hours' END,updated_at=now() WHERE id=j.id RETURNING *;
END $function$;

-- 3. Every request on the line around a reply, for the edge function's matcher: broker-name check and saved number per broker.
CREATE OR REPLACE FUNCTION public.scanner_reply_candidates(_event uuid)
RETURNS TABLE(id uuid, broker_id uuid, status text, provider_message_id text, source_url text, send_reserved_at timestamptz,
  reply_deadline timestamptz, name_hit boolean, saved_phone text, scanner_phone text)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public AS $$
#variable_conflict use_column
DECLARE e public.broker_wa_scanner_events;
BEGIN
 IF auth.role() IS DISTINCT FROM 'service_role' THEN RAISE EXCEPTION 'forbidden' USING ERRCODE='42501'; END IF;
 SELECT * INTO e FROM public.broker_wa_scanner_events ev WHERE ev.id=_event;
 IF NOT FOUND THEN RETURN; END IF;
 RETURN QUERY SELECT j.id, j.broker_id, j.status, j.provider_message_id, j.source_url, j.send_reserved_at, j.reply_deadline,
   public.scanner_reply_names_broker_flexible(e.reply_text, j.broker_id), c.whatsapp_phone, j.scanner_phone
  FROM public.broker_wa_scanner_jobs j
  LEFT JOIN public.broker_whatsapp_contacts c ON c.broker_id=j.broker_id
  WHERE j.instance_id=e.instance_id AND e.chat_id=j.target_phone||'@c.us'
    AND j.send_reserved_at BETWEEN coalesce(e.event_at,e.created_at)-interval '6 hours' AND coalesce(e.event_at,e.created_at)+interval '5 seconds'
  ORDER BY j.send_reserved_at DESC LIMIT 200;
END $$;
REVOKE ALL ON FUNCTION public.scanner_reply_candidates(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.scanner_reply_candidates(uuid) TO service_role;

-- 4. The save re-checks the same evidence (never "the latest pending request"):
-- our request (quoted message id, ad URL or ad id), the broker name, or the broker's saved number in the reply,
-- and nothing in the reply may point to another broker asked on this line in the last 6 hours.
-- A reply that fails is logged as unmatched and the request keeps waiting for its own reply.
CREATE OR REPLACE FUNCTION public.complete_broker_wa_scanner_reply(_event uuid, _job uuid, _phone text, _reason text)
 RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE e public.broker_wa_scanner_events; j public.broker_wa_scanner_jobs; existing text; final_status text; s public.broker_wa_scanner_settings;
  item text; strong boolean; pj boolean; nj boolean; p_other boolean; n_other boolean;
BEGIN
 IF auth.role() IS DISTINCT FROM 'service_role' THEN RAISE EXCEPTION 'forbidden' USING ERRCODE='42501'; END IF;
 SELECT * INTO s FROM public.broker_wa_scanner_settings WHERE id FOR UPDATE;
 SELECT * INTO e FROM public.broker_wa_scanner_events WHERE id=_event FOR UPDATE;
 IF NOT FOUND OR e.status<>'received' THEN RETURN jsonb_build_object('ok',true,'duplicate',true); END IF;
 SELECT * INTO j FROM public.broker_wa_scanner_jobs WHERE id=_job FOR UPDATE;
 IF NOT FOUND OR j.status<>'awaiting_reply' OR j.instance_id IS DISTINCT FROM e.instance_id OR e.chat_id IS DISTINCT FROM j.target_phone||'@c.us' OR e.sender IS DISTINCT FROM e.chat_id OR e.event_at<j.send_reserved_at-interval '5 seconds' OR e.event_at>j.reply_deadline OR NOT public.scanner_broker_eligible(j.broker_id,j.listing_id,j.created_by,j.source_url) THEN
  UPDATE public.broker_wa_scanner_events SET status='needs_manual',reason='untrusted_or_stale_correlation' WHERE id=e.id; RETURN jsonb_build_object('ok',false,'reason','untrusted_or_stale_correlation');
 END IF;
 item := substring(j.source_url from '/realestate/item/([a-zA-Z0-9]+)');
 strong := (coalesce(e.quoted_id,'')<>'' AND e.quoted_id=j.provider_message_id)
   OR position(j.source_url IN coalesce(e.reply_text,''))>0
   OR (length(coalesce(item,''))>=5 AND coalesce(e.reply_text,'') ~ ('(^|[^A-Za-z0-9])'||item||'([^A-Za-z0-9]|$)'));
 pj := _phone IS NOT NULL AND EXISTS(SELECT 1 FROM public.broker_whatsapp_contacts c WHERE c.broker_id=j.broker_id AND c.whatsapp_phone=_phone);
 nj := public.scanner_reply_names_broker_flexible(e.reply_text,j.broker_id);
 p_other := _phone IS NOT NULL AND EXISTS(SELECT 1 FROM public.broker_wa_scanner_jobs o JOIN public.broker_whatsapp_contacts c ON c.broker_id=o.broker_id AND c.whatsapp_phone=_phone
   WHERE o.broker_id<>j.broker_id AND o.instance_id=j.instance_id AND o.target_phone=j.target_phone
     AND o.send_reserved_at BETWEEN e.event_at-interval '6 hours' AND e.event_at+interval '5 seconds');
 n_other := EXISTS(SELECT 1 FROM public.broker_wa_scanner_jobs o
   WHERE o.broker_id<>j.broker_id AND o.instance_id=j.instance_id AND o.target_phone=j.target_phone
     AND o.send_reserved_at BETWEEN e.event_at-interval '6 hours' AND e.event_at+interval '5 seconds'
     AND public.scanner_reply_names_broker_flexible(e.reply_text,o.broker_id));
 IF NOT ((strong AND (pj OR nj OR NOT (p_other OR n_other)))
   OR (NOT p_other AND ((pj AND (nj OR NOT n_other)) OR (NOT pj AND nj AND NOT n_other)))) THEN
  UPDATE public.broker_wa_scanner_events SET status='needs_manual',reason='unmatched_reply' WHERE id=e.id;
  RETURN jsonb_build_object('ok',false,'reason','unmatched_reply');
 END IF;
 IF s.instance_id IS DISTINCT FROM j.instance_id OR s.scanner_phone IS DISTINCT FROM j.scanner_phone THEN
  UPDATE public.broker_wa_scanner_events SET status='needs_manual',reason='scanner_paused_or_reconfigured' WHERE id=e.id; RETURN jsonb_build_object('ok',false,'reason','scanner_paused_or_reconfigured');
 END IF;
 IF NOT s.enabled OR s.paused THEN RETURN jsonb_build_object('ok',false,'reason','deferred_while_paused'); END IF;
 -- A verify-only reply records the result and never inserts or deletes saved numbers.
 IF j.verify_only THEN
  UPDATE public.broker_wa_audit_samples SET found_phone=_phone, reply_text=left(e.reply_text,2000),
    name_ok=public.scanner_reply_names_broker_flexible(e.reply_text,j.broker_id),
    result=CASE WHEN _phone IS NULL THEN 'no_phone' WHEN _phone=saved_phone THEN 'match' ELSE 'mismatch' END, checked_at=now()
   WHERE job_id=j.id;
  UPDATE public.broker_wa_scanner_jobs SET status='completed',last_error='verify_only',completed_at=now(),updated_at=now() WHERE id=j.id;
  UPDATE public.broker_wa_scanner_events SET status='completed',reason='verify_only_recorded',job_id=j.id,workspace_owner_id=j.workspace_owner_id WHERE id=e.id;
  RETURN jsonb_build_object('ok',true,'status','verify_only');
 END IF;
 final_status:='needs_manual';
 IF _phone IS NOT NULL THEN
  IF _phone !~ '^9725[0-9]{8}$' OR _phone IN('972559895695','972537983832',j.scanner_phone,j.target_phone) THEN RAISE EXCEPTION 'invalid_personal_number'; END IF;
  PERFORM pg_advisory_xact_lock(hashtext('broker_whatsapp_phone:'||_phone));
  IF EXISTS(SELECT 1 FROM public.broker_whatsapp_shared_numbers WHERE whatsapp_phone=_phone) OR EXISTS(SELECT 1 FROM public.broker_whatsapp_contacts WHERE whatsapp_phone=_phone AND broker_id<>j.broker_id) THEN
   _reason:='shared_whatsapp_number';
   INSERT INTO public.broker_whatsapp_shared_numbers(whatsapp_phone,reason) VALUES(_phone,'seen_for_multiple_brokers') ON CONFLICT DO NOTHING;
   DELETE FROM public.broker_whatsapp_contacts WHERE whatsapp_phone=_phone AND source_url<>'manual';
  ELSE
   INSERT INTO public.broker_whatsapp_contacts(broker_id,workspace_owner_id,whatsapp_phone,whatsapp_link,source_url) VALUES(j.broker_id,j.workspace_owner_id,_phone,'https://wa.me/'||_phone,j.source_url) ON CONFLICT(broker_id) DO NOTHING;
   SELECT whatsapp_phone INTO existing FROM public.broker_whatsapp_contacts WHERE broker_id=j.broker_id AND workspace_owner_id=j.workspace_owner_id FOR UPDATE;
   IF existing=_phone THEN final_status:='completed'; _reason:='verified_reply_saved'; ELSE _reason:='manual_contact_preserved'; END IF;
  END IF;
 END IF;
 UPDATE public.broker_wa_scanner_jobs SET status=final_status,last_error=CASE WHEN final_status='completed' THEN NULL ELSE left(_reason,300) END,completed_at=CASE WHEN final_status='completed' THEN now() ELSE NULL END,updated_at=now() WHERE id=j.id;
 UPDATE public.broker_wa_scanner_events SET status=final_status,reason=left(_reason,300),job_id=j.id,workspace_owner_id=j.workspace_owner_id WHERE id=e.id;
 IF final_status='completed' THEN INSERT INTO public.audit_logs(actor_id,action,target_table,target_id,details) VALUES(j.created_by,'super_admin.broker_wa_scanner_saved','broker_whatsapp_contacts',j.broker_id,jsonb_build_object('scanner_job',j.id,'reply_event',e.id)); END IF;
 RETURN jsonb_build_object('ok',true,'status',final_status);
END $function$;

INSERT INTO public.deploy_migrations_applied(name) VALUES ('20261220040000_broker_wa_audit_next') ON CONFLICT DO NOTHING;
