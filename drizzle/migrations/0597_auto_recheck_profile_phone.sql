-- The re-check of undelivered invitations failed for brokers with no saved WhatsApp contact (their invitation went to the
-- profile phone): the sample needs the number to compare. It now uses the profile phone, so the same number in Yad2 archives
-- the card and a different one replaces it and sends again. One broker that fails no longer stops the whole button.
CREATE OR REPLACE FUNCTION public.broker_wa_auto_recheck(_broker uuid, _actor uuid, _message text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE run uuid := gen_random_uuid(); r record; jid uuid; top bigint;
BEGIN
 IF _broker IS NULL OR _actor IS NULL OR coalesce(_message,'')='' THEN RETURN jsonb_build_object('ok',false,'error','missing'); END IF;
 IF EXISTS(SELECT 1 FROM public.broker_wa_audit_samples WHERE auto_source_message=_message) THEN RETURN jsonb_build_object('ok',true,'duplicate',true); END IF;
 IF NOT public.has_role(_actor,'super_admin') THEN RETURN jsonb_build_object('ok',false,'error','actor'); END IF;
 IF NOT EXISTS(SELECT 1 FROM public.broker_wa_scanner_settings WHERE id AND enabled AND NOT paused AND scanner_phone IS NOT NULL) THEN RETURN jsonb_build_object('ok',false,'error','scanner_not_active'); END IF;
 IF NOT EXISTS(SELECT 1 FROM public.admin_broker_onboarding o WHERE o.user_id=_broker AND o.first_login_at IS NULL)
    OR EXISTS(SELECT 1 FROM public.profiles p WHERE p.id=_broker AND p.archived_at IS NOT NULL) THEN RETURN jsonb_build_object('ok',false,'error','not_waiting'); END IF;
 IF (SELECT count(*) FROM public.broker_wa_audit_samples WHERE broker_id=_broker AND auto AND created_at>now()-interval '7 days')>=2 THEN RETURN jsonb_build_object('ok',false,'error','limit'); END IF;
 IF EXISTS(SELECT 1 FROM public.broker_wa_scanner_jobs a WHERE a.broker_id=_broker AND a.status IN('pending_source','reading_source','ready','sending','awaiting_reply')) THEN RETURN jsonb_build_object('ok',false,'error','busy'); END IF;
 SELECT bc.whatsapp_phone, bc.source_url contact_source, l.id listing_id, l.source_url listing_url INTO r
  FROM (SELECT _broker AS broker_id) b
  LEFT JOIN public.broker_whatsapp_contacts bc ON bc.broker_id=b.broker_id AND bc.workspace_owner_id=b.broker_id
  LEFT JOIN LATERAL (
   SELECT li.id, li.source_url FROM public.listings li
   WHERE li.user_id=b.broker_id AND li.workspace_owner_id=b.broker_id AND li.source='yad2'
     AND li.source_url ~ '^https://www\.yad2\.co\.il/realestate/item/[a-zA-Z0-9]+(\?.*)?$'
   ORDER BY EXISTS(SELECT 1 FROM public.broker_wa_scanner_jobs x WHERE x.broker_id=b.broker_id AND x.listing_id=li.id), li.created_at DESC LIMIT 1) l ON true;
 IF r.listing_id IS NULL OR NOT public.scanner_broker_eligible(_broker, r.listing_id, _actor, r.listing_url) THEN RETURN jsonb_build_object('ok',false,'error','no_yad2_listing'); END IF;
 SELECT coalesce(max(queue_priority),0)+1 INTO top FROM public.broker_wa_scanner_jobs WHERE status IN('pending_source','reading_source','ready');
 INSERT INTO public.broker_wa_scanner_jobs(broker_id,workspace_owner_id,listing_id,source_url,created_by,consent_at,verify_only,created_at,next_source_at,queue_priority)
  VALUES(_broker,_broker,r.listing_id,r.listing_url,_actor,now(),true,now(),now(),top) ON CONFLICT DO NOTHING RETURNING id INTO jid;
 IF jid IS NULL THEN RETURN jsonb_build_object('ok',false,'error','busy'); END IF;
 INSERT INTO public.broker_wa_audit_samples(run_id,broker_id,saved_phone,saved_source,job_id,created_at,reset_invite,auto,auto_source_message,auto_actor)
  VALUES(run,_broker,coalesce(r.whatsapp_phone,
   (SELECT CASE WHEN d ~ '^05[0-9]{8}$' THEN '972'||substr(d,2) WHEN d ~ '^9725[0-9]{8}$' THEN d END FROM (SELECT regexp_replace(coalesce(p.phone,''),'[^0-9]','','g') d FROM public.profiles p WHERE p.id=_broker) x),
   ''),coalesce(r.contact_source,'profile'),jid,now(),true,true,_message,_actor);
 INSERT INTO public.audit_logs(actor_id,action,target_table,target_id,details)
  VALUES(_actor,'system.broker_wa_auto_recheck','broker_wa_audit_samples',run::text,jsonb_build_object('broker_id',_broker,'job_id',jid,'message_id',_message));
 RETURN jsonb_build_object('ok',true,'run_id',run,'job_id',jid);
END $$;
REVOKE ALL ON FUNCTION public.broker_wa_auto_recheck(uuid,uuid,text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.broker_wa_auto_recheck(uuid,uuid,text) TO service_role;

CREATE OR REPLACE FUNCTION public.start_broker_wa_auto_recheck_for(_ids uuid[])
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE b uuid; r jsonb; started int := 0; archived int := 0; busy int := 0; skipped int := 0; failed int := 0; stamp text := to_char(now(),'YYYYMMDDHH24MISS');
BEGIN
 IF NOT public.has_role(auth.uid(),'super_admin') THEN RAISE EXCEPTION 'forbidden' USING ERRCODE='42501'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.broker_wa_scanner_settings WHERE id AND enabled AND NOT paused AND scanner_phone IS NOT NULL) THEN RETURN jsonb_build_object('ok',false,'error','scanner_not_active'); END IF;
 FOREACH b IN ARRAY (coalesce(_ids,'{}'::uuid[]))[1:200] LOOP
  -- One broker that fails never stops the others.
  BEGIN
   r := public.broker_wa_auto_recheck(b, auth.uid(), 'manual:'||b||':'||stamp);
  EXCEPTION WHEN OTHERS THEN
   failed := failed+1;
   INSERT INTO public.audit_logs(actor_id,action,target_table,target_id,details) VALUES(auth.uid(),'super_admin.broker_wa_auto_recheck_error','profiles',b::text,jsonb_build_object('error',left(SQLERRM,300)));
   CONTINUE;
  END;
  IF (r->>'ok')::boolean AND r->>'job_id' IS NOT NULL THEN started := started+1;
  ELSIF r->>'error'='no_yad2_listing' THEN
   UPDATE public.profiles p SET archived_at=now() WHERE p.id=b AND p.archived_at IS NULL
    AND NOT EXISTS(SELECT 1 FROM public.user_roles ur WHERE ur.user_id=p.id AND ur.role='super_admin')
    AND EXISTS(SELECT 1 FROM public.admin_broker_onboarding o WHERE o.user_id=p.id AND o.first_login_at IS NULL);
   IF FOUND THEN archived := archived+1;
    INSERT INTO public.audit_logs(actor_id,action,target_table,target_id,details) VALUES(auth.uid(),'super_admin.broker_wa_auto_archived','profiles',b::text,jsonb_build_object('reason','undelivered_no_yad2_listing'));
   END IF;
  ELSIF r->>'error' IN ('busy','limit') THEN busy := busy+1;
  ELSE skipped := skipped+1; END IF;
 END LOOP;
 RETURN jsonb_build_object('ok',true,'started',started,'archived',archived,'busy',busy,'skipped',skipped,'failed',failed);
END $$;
REVOKE ALL ON FUNCTION public.start_broker_wa_auto_recheck_for(uuid[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.start_broker_wa_auto_recheck_for(uuid[]) TO authenticated;

INSERT INTO public.deploy_migrations_applied(name) VALUES ('20261220330000_auto_recheck_profile_phone') ON CONFLICT DO NOTHING;
