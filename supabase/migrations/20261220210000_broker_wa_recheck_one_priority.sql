-- A single Yad2 re-check from the users card jumps ahead of the whole scanner queue, and the card follows its state.
CREATE OR REPLACE FUNCTION public.start_broker_wa_recheck_one(_broker uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE me uuid := auth.uid(); run uuid := gen_random_uuid(); r record; jid uuid; top bigint;
BEGIN
 IF NOT public.has_role(me,'super_admin') OR EXISTS(SELECT 1 FROM public.demo_view_accounts WHERE user_id=me) THEN RAISE EXCEPTION 'forbidden' USING ERRCODE='42501'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.broker_wa_scanner_settings WHERE id AND enabled AND NOT paused AND scanner_phone IS NOT NULL) THEN
  RETURN jsonb_build_object('ok',false,'error','scanner_not_active');
 END IF;
 IF EXISTS(SELECT 1 FROM public.broker_wa_scanner_jobs a WHERE a.broker_id=_broker AND a.status IN('pending_source','reading_source','ready','sending','awaiting_reply')) THEN
  -- Already open: move it to the front instead of refusing.
  SELECT coalesce(max(queue_priority),0)+1 INTO top FROM public.broker_wa_scanner_jobs WHERE status IN('pending_source','reading_source','ready');
  UPDATE public.broker_wa_scanner_jobs SET queue_priority=top,next_source_at=least(coalesce(next_source_at,now()),now()),updated_at=now()
   WHERE broker_id=_broker AND status IN('pending_source','reading_source','ready');
  RETURN jsonb_build_object('ok',true,'promoted',true);
 END IF;
 SELECT bc.whatsapp_phone, bc.source_url contact_source, l.id listing_id, l.source_url listing_url,
        (o.user_id IS NOT NULL AND o.first_login_at IS NULL) not_signed_in
  INTO r
  FROM (SELECT _broker AS broker_id) b
  LEFT JOIN public.broker_whatsapp_contacts bc ON bc.broker_id=b.broker_id AND bc.workspace_owner_id=b.broker_id
  LEFT JOIN public.admin_broker_onboarding o ON o.user_id=b.broker_id
  LEFT JOIN LATERAL (
   SELECT li.id, li.source_url FROM public.listings li
   WHERE li.user_id=b.broker_id AND li.workspace_owner_id=b.broker_id AND li.source='yad2'
     AND li.source_url ~ '^https://www\.yad2\.co\.il/realestate/item/[a-zA-Z0-9]+(\?.*)?$'
   ORDER BY EXISTS(SELECT 1 FROM public.broker_wa_scanner_jobs x WHERE x.broker_id=b.broker_id AND x.listing_id=li.id), li.created_at DESC LIMIT 1) l ON true;
 IF r.listing_id IS NULL OR NOT public.scanner_broker_eligible(_broker, r.listing_id, me, r.listing_url) THEN
  RETURN jsonb_build_object('ok',false,'error','no_yad2_listing');
 END IF;
 SELECT coalesce(max(queue_priority),0)+1 INTO top FROM public.broker_wa_scanner_jobs WHERE status IN('pending_source','reading_source','ready');
 INSERT INTO public.broker_wa_scanner_jobs(broker_id,workspace_owner_id,listing_id,source_url,created_by,consent_at,verify_only,created_at,next_source_at,queue_priority)
  VALUES(_broker,_broker,r.listing_id,r.listing_url,me,now(),true,now(),now(),top) ON CONFLICT DO NOTHING RETURNING id INTO jid;
 IF jid IS NULL THEN RETURN jsonb_build_object('ok',false,'error','busy'); END IF;
 INSERT INTO public.broker_wa_audit_samples(run_id,broker_id,saved_phone,saved_source,job_id,created_at,reset_invite)
  VALUES(run,_broker,r.whatsapp_phone,coalesce(r.contact_source,'yad2'),jid,now(),coalesce(r.not_signed_in,false));
 INSERT INTO public.audit_logs(actor_id,action,target_table,target_id,details)
  VALUES(me,'super_admin.broker_wa_recheck_one','broker_wa_audit_samples',run::text,jsonb_build_object('broker_id',_broker,'job_id',jid,'priority',top));
 RETURN jsonb_build_object('ok',true,'run_id',run,'job_id',jid);
END $$;
REVOKE ALL ON FUNCTION public.start_broker_wa_recheck_one(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.start_broker_wa_recheck_one(uuid) TO authenticated;

-- The card's button: the latest re-check of this broker, its job state and what Yad2 answered.
CREATE OR REPLACE FUNCTION public.get_broker_wa_recheck_one(_broker uuid)
RETURNS TABLE(job_status text, result text, saved_phone text, found_phone text, fixed_at timestamptz, created_at timestamptz, checked_at timestamptz, ahead int)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public AS $$
BEGIN
 IF NOT public.has_role(auth.uid(),'super_admin') THEN RAISE EXCEPTION 'forbidden' USING ERRCODE='42501'; END IF;
 RETURN QUERY SELECT j.status, s.result, s.saved_phone, s.found_phone, s.fixed_at, s.created_at, s.checked_at,
  (SELECT count(*)::int FROM public.broker_wa_scanner_jobs x WHERE x.status IN('pending_source','reading_source','ready') AND x.id<>j.id
     AND (x.queue_priority>j.queue_priority OR (x.queue_priority=j.queue_priority AND x.created_at<j.created_at)))
  FROM public.broker_wa_audit_samples s JOIN public.broker_wa_scanner_jobs j ON j.id=s.job_id
  WHERE s.broker_id=_broker ORDER BY s.created_at DESC LIMIT 1;
END $$;
REVOKE ALL ON FUNCTION public.get_broker_wa_recheck_one(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_broker_wa_recheck_one(uuid) TO authenticated;

INSERT INTO public.deploy_migrations_applied(name) VALUES ('20261220210000_broker_wa_recheck_one_priority') ON CONFLICT DO NOTHING;
