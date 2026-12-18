-- A targeted recheck: re-ask Yad2, from the scanner line only, about the chosen brokers (for example invitations that were sent and never delivered).
-- Same safety as the random sample: verify_only jobs, saved numbers are never changed by the check itself.
CREATE OR REPLACE FUNCTION public.start_broker_wa_audit_for(_ids uuid[])
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE me uuid := auth.uid(); run uuid := gen_random_uuid(); r record; jid uuid; n int := 0; asked int := coalesce(array_length(_ids,1),0);
BEGIN
 IF NOT public.has_role(me,'super_admin') OR EXISTS(SELECT 1 FROM public.demo_view_accounts WHERE user_id=me) THEN RAISE EXCEPTION 'forbidden' USING ERRCODE='42501'; END IF;
 IF asked = 0 THEN RETURN jsonb_build_object('ok',true,'count',0,'asked',0); END IF;
 IF NOT EXISTS(SELECT 1 FROM public.broker_wa_scanner_settings WHERE id AND enabled AND NOT paused AND scanner_phone IS NOT NULL) THEN
  RETURN jsonb_build_object('ok',false,'error','scanner_not_active');
 END IF;
 IF EXISTS(SELECT 1 FROM public.broker_wa_scanner_jobs WHERE verify_only AND status IN('pending_source','reading_source','ready','sending','awaiting_reply')) THEN
  RETURN jsonb_build_object('ok',false,'error','sample_running');
 END IF;
 FOR r IN
  SELECT bc.broker_id, bc.whatsapp_phone, bc.source_url, l.id listing_id, l.source_url listing_url
  FROM public.broker_whatsapp_contacts bc
  CROSS JOIN LATERAL (
   SELECT li.id, li.source_url FROM public.listings li
   WHERE li.user_id=bc.broker_id AND li.workspace_owner_id=bc.broker_id AND li.source='yad2'
     AND li.source_url ~ '^https://www\.yad2\.co\.il/realestate/item/[a-zA-Z0-9]+(\?.*)?$'
     AND NOT EXISTS(SELECT 1 FROM public.broker_wa_scanner_jobs x WHERE x.broker_id=bc.broker_id AND x.listing_id=li.id)
   ORDER BY li.created_at DESC LIMIT 1) l
  WHERE bc.broker_id = ANY(_ids) AND bc.workspace_owner_id=bc.broker_id
    AND NOT EXISTS(SELECT 1 FROM public.broker_wa_scanner_jobs a WHERE a.broker_id=bc.broker_id AND a.status IN('pending_source','reading_source','ready','sending','awaiting_reply'))
    AND public.scanner_broker_eligible(bc.broker_id, l.id, me, l.source_url)
  LIMIT 100
 LOOP
  INSERT INTO public.broker_wa_scanner_jobs(broker_id,workspace_owner_id,listing_id,source_url,created_by,consent_at,verify_only)
   VALUES(r.broker_id,r.broker_id,r.listing_id,r.listing_url,me,now(),true) ON CONFLICT DO NOTHING RETURNING id INTO jid;
  IF jid IS NOT NULL THEN
   INSERT INTO public.broker_wa_audit_samples(run_id,broker_id,saved_phone,saved_source,job_id) VALUES(run,r.broker_id,r.whatsapp_phone,r.source_url,jid);
   n := n+1;
  END IF;
  jid := NULL;
 END LOOP;
 INSERT INTO public.audit_logs(actor_id,action,target_table,target_id,details) VALUES(me,'super_admin.broker_wa_audit_targeted','broker_wa_audit_samples',run::text,jsonb_build_object('count',n,'asked',asked));
 RETURN jsonb_build_object('ok',true,'run_id',run,'count',n,'asked',asked);
END $$;
REVOKE ALL ON FUNCTION public.start_broker_wa_audit_for(uuid[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.start_broker_wa_audit_for(uuid[]) TO authenticated;

INSERT INTO public.deploy_migrations_applied(name) VALUES ('20261219110000_broker_wa_audit_targeted') ON CONFLICT DO NOTHING;
