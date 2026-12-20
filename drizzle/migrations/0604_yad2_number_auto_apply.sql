-- A number Yad2 gives now that differs from the saved one replaces it right away, with no approval step.
-- Applies to every recheck (manual runs too), and once now to the mismatches still waiting for a manual update.

CREATE OR REPLACE FUNCTION public.broker_wa_apply_yad2_number(_broker uuid, _owner uuid, _phone text, _source text, _job uuid, _actor uuid)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE old_phone text; saved text;
BEGIN
 IF _phone IS NULL OR _phone !~ '^9725[0-9]{8}$' OR _phone IN('972559895695','972537983832') THEN RETURN false; END IF;
 PERFORM pg_advisory_xact_lock(hashtext('broker_whatsapp_phone:'||_phone));
 IF EXISTS(SELECT 1 FROM public.broker_whatsapp_shared_numbers WHERE whatsapp_phone=_phone)
    OR EXISTS(SELECT 1 FROM public.broker_whatsapp_contacts WHERE whatsapp_phone=_phone AND broker_id<>_broker) THEN RETURN false; END IF;
 SELECT s.saved_phone INTO saved FROM public.broker_wa_audit_samples s WHERE s.job_id=_job LIMIT 1;
 SELECT p.phone INTO old_phone FROM public.profiles p WHERE p.id=_broker;
 UPDATE public.broker_whatsapp_contacts SET whatsapp_phone=_phone, whatsapp_link='https://wa.me/'||_phone, source_url=coalesce(_source,source_url), discovered_at=now()
  WHERE broker_id=_broker;
 IF NOT FOUND THEN
  INSERT INTO public.broker_whatsapp_contacts(broker_id,workspace_owner_id,whatsapp_phone,whatsapp_link,source_url,discovered_at)
   VALUES(_broker,coalesce(_owner,_broker),_phone,'https://wa.me/'||_phone,_source,now()) ON CONFLICT(broker_id) DO NOTHING;
 END IF;
 UPDATE public.leads l SET preferences=coalesce(l.preferences,'{}'::jsonb) || jsonb_build_object('whatsapp_number', _phone)
  WHERE public.has_role(l.workspace_owner_id,'super_admin')
    AND length(regexp_replace(coalesce(l.phone_number,''),'\D','','g'))>=9
    AND right(regexp_replace(coalesce(l.phone_number,''),'\D','','g'),9) IN (
      right(regexp_replace(coalesce(old_phone,''),'\D','','g'),9), right(regexp_replace(coalesce(saved,''),'\D','','g'),9));
 UPDATE public.broker_wa_audit_samples SET fixed_at=now() WHERE job_id=_job AND fixed_at IS NULL;
 INSERT INTO public.audit_logs(actor_id,action,target_table,target_id,details)
  VALUES(_actor,'system.broker_wa_yad2_number_applied','broker_whatsapp_contacts',_broker::text,jsonb_build_object('scanner_job',_job));
 RETURN true;
END $$;
REVOKE ALL ON FUNCTION public.broker_wa_apply_yad2_number(uuid,uuid,text,text,uuid,uuid) FROM PUBLIC, anon, authenticated;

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
 -- A verify-only reply records the result; a different number replaces the saved one below.
 IF j.verify_only THEN
  UPDATE public.broker_wa_audit_samples SET found_phone=_phone, reply_text=left(e.reply_text,2000),
    name_ok=public.scanner_reply_names_broker_flexible(e.reply_text,j.broker_id),
    result=CASE WHEN _phone IS NULL THEN 'no_phone' WHEN _phone=saved_phone THEN 'match' ELSE 'mismatch' END, checked_at=now()
   WHERE job_id=j.id;
  -- A different number that Yad2 gives now replaces the saved one at once, with no approval step:
  -- the contact row (created when the saved number came from the profile only) and the broker's CRM cards.
  -- Only the system's own lines and a number that belongs to another broker or the shared list are never written.
  IF _phone IS NOT NULL AND _phone ~ '^9725[0-9]{8}$' AND _phone NOT IN('972559895695','972537983832',j.scanner_phone,j.target_phone)
     AND _phone IS DISTINCT FROM (SELECT saved_phone FROM public.broker_wa_audit_samples WHERE job_id=j.id LIMIT 1) THEN
   PERFORM public.broker_wa_apply_yad2_number(j.broker_id, j.workspace_owner_id, _phone, j.source_url, j.id, j.created_by);
  END IF;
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


-- Once now: the latest check of each broker that still waits on a different Yad2 number.
DO $$
DECLARE s record;
BEGIN
 FOR s IN SELECT DISTINCT ON (x.broker_id) x.broker_id, x.found_phone, x.job_id, x.result, x.fixed_at, j.workspace_owner_id, j.source_url, j.created_by
   FROM public.broker_wa_audit_samples x JOIN public.broker_wa_scanner_jobs j ON j.id=x.job_id
   WHERE x.result IS NOT NULL ORDER BY x.broker_id, x.checked_at DESC NULLS LAST, x.created_at DESC LOOP
  IF s.result='mismatch' AND s.fixed_at IS NULL THEN
   IF EXISTS(SELECT 1 FROM public.broker_whatsapp_contacts c WHERE c.broker_id=s.broker_id AND c.whatsapp_phone=s.found_phone) THEN
    UPDATE public.broker_wa_audit_samples SET fixed_at=now() WHERE job_id=s.job_id; -- already updated by hand
   ELSE
    PERFORM public.broker_wa_apply_yad2_number(s.broker_id, s.workspace_owner_id, s.found_phone, s.source_url, s.job_id, s.created_by);
   END IF;
  END IF;
 END LOOP;
END $$;

INSERT INTO public.deploy_migrations_applied(name) VALUES ('20261220370000_yad2_number_auto_apply') ON CONFLICT DO NOTHING;
