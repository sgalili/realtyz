CREATE OR REPLACE FUNCTION public.start_fresh_broker_import_job(_actor uuid, _target integer, _min integer, _max integer, _checkpoint jsonb)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE new_id uuid;
BEGIN
 IF auth.role() IS DISTINCT FROM 'service_role' OR NOT public.has_role(_actor,'super_admin') THEN RAISE EXCEPTION 'forbidden'; END IF;
 IF _target NOT BETWEEN 1 AND 1000 OR _min NOT BETWEEN 1 AND 10 OR _max NOT BETWEEN _min AND 50 THEN RAISE EXCEPTION 'invalid_import_parameters'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended('broker_import_start:'||_actor::text,0));
 PERFORM id FROM public.broker_import_jobs WHERE created_by=_actor FOR UPDATE;
 IF EXISTS(SELECT 1 FROM public.broker_import_jobs WHERE created_by=_actor AND lease_until>now()) THEN RAISE EXCEPTION 'הפעולה הקודמת עדיין מסתיימת; יש לעצור ולהמתין לסיומה לפני ייבוא חדש'; END IF;
 UPDATE public.broker_import_jobs SET status='completed',stage='completed',error=NULL,lease_token=NULL,lease_until=NULL,updated_at=now() WHERE created_by=_actor AND status IN ('running','paused','failed');
 INSERT INTO public.broker_import_jobs(workspace_owner_id,created_by,target_brokers,min_listings,max_listings,checkpoint,stage)
 VALUES(_actor,_actor,_target,_min,_max,
   CASE WHEN jsonb_typeof(_checkpoint)='object' AND _checkpoint ? 'phase' THEN _checkpoint
        ELSE jsonb_build_object('page',1,'deal','sale','rows','[]'::jsonb,'brokers','[]'::jsonb,'brokerIndex',0,'listingIndex',0,'phase','scanning','freshSearch',true) END,
   COALESCE(_checkpoint->>'phase','scanning')) RETURNING id INTO new_id;
 RETURN new_id;
END $$;
REVOKE ALL ON FUNCTION public.start_fresh_broker_import_job(uuid,integer,integer,integer,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.start_fresh_broker_import_job(uuid,integer,integer,integer,jsonb) TO service_role;

CREATE OR REPLACE FUNCTION public.spawn_repeated_import(j public.broker_import_jobs) RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE c jsonb; seed jsonb; pending jsonb; new_id uuid;
BEGIN
 IF NOT j.repeat_enabled THEN RETURN 'disabled'; END IF;
 IF j.status<>'completed' THEN RETURN 'not_completed'; END IF;
 IF EXISTS(SELECT 1 FROM public.broker_import_jobs WHERE repeat_parent_id=j.id) THEN RETURN 'exists'; END IF;
 IF NOT public.has_role(j.created_by,'super_admin') OR EXISTS(SELECT 1 FROM public.demo_view_accounts WHERE user_id=j.created_by) THEN RETURN 'forbidden'; END IF;
 seed:=COALESCE(j.repeat_seed,j.checkpoint);
 IF seed->>'source'='urls' AND COALESCE((seed->>'autoDevelopers')::boolean,false)=false THEN RETURN 'urls'; END IF;
 c:=jsonb_build_object('execution','external','source',COALESCE(seed->>'source','agencies'),'requestType',COALESCE(seed->>'requestType','brokers'),'autoDevelopers',COALESCE((seed->>'autoDevelopers')::boolean,false),'expectedProjects',seed->'expectedProjects','maxProjects',seed->'maxProjects','targetDevelopers',seed->'targetDevelopers','totalBrokerUrls',seed->'totalBrokerUrls','totalDeveloperUrls',seed->'totalDeveloperUrls','phase',CASE WHEN COALESCE((seed->>'autoDevelopers')::boolean,false) THEN 'developer_discovering' ELSE 'scanning' END);
 SELECT COALESCE(jsonb_agg(e),'[]'::jsonb) INTO pending FROM jsonb_array_elements(COALESCE(j.checkpoint->'workerEntities','[]'::jsonb)) e WHERE NOT COALESCE(j.checkpoint->'workerProcessed','[]'::jsonb) ? (e->>'url');
 IF jsonb_array_length(pending)>0 OR jsonb_array_length(COALESCE(j.checkpoint->'workerFrontier','[]'::jsonb))>0 THEN
  c:=c||jsonb_build_object('workerEntities',pending,'workerFrontier',COALESCE(j.checkpoint->'workerFrontier','[]'::jsonb),'workerVisited',COALESCE(j.checkpoint->'workerVisited','[]'::jsonb),'workerProcessed',COALESCE(j.checkpoint->'workerProcessed','[]'::jsonb));
 ELSE
  c:=c||jsonb_build_object(
   'waitUntil',extract(epoch FROM clock_timestamp())*1000+180000,
   'waitReason','repeat',
   'workerEntities','[]'::jsonb,
   'workerFrontier',jsonb_build_array(CASE WHEN COALESCE((seed->>'autoDevelopers')::boolean,false) THEN 'https://www.yad2.co.il/yad1/developers' ELSE 'https://www.yad2.co.il/realestate/agencies' END),
   'workerVisited','[]'::jsonb,
   'workerProcessed','[]'::jsonb,
   'workerEnrichment','[]'::jsonb,
   'workerEnrichedIds','[]'::jsonb
  );
 END IF;
 INSERT INTO public.broker_import_jobs(workspace_owner_id,created_by,target_brokers,min_listings,max_listings,checkpoint,status,stage,repeat_enabled,repeat_seed,repeat_parent_id)
 VALUES(j.workspace_owner_id,j.created_by,j.target_brokers,j.min_listings,j.max_listings,c,'queued','queued',true,seed,j.id)
 ON CONFLICT (repeat_parent_id) WHERE repeat_parent_id IS NOT NULL DO NOTHING RETURNING id INTO new_id;
 RETURN CASE WHEN new_id IS NULL THEN 'exists' ELSE 'started' END;
END $$;
REVOKE ALL ON FUNCTION public.spawn_repeated_import(public.broker_import_jobs) FROM PUBLIC,anon,authenticated;

CREATE OR REPLACE FUNCTION public.claim_external_import_job(_worker text) RETURNS SETOF public.broker_import_jobs LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE j public.broker_import_jobs;
BEGIN
 IF auth.role() IS DISTINCT FROM 'service_role' THEN RAISE EXCEPTION 'forbidden' USING ERRCODE='42501'; END IF;
 IF length(btrim(_worker)) NOT BETWEEN 1 AND 100 THEN RAISE EXCEPTION 'invalid_worker'; END IF;
 SELECT * INTO j FROM public.broker_import_jobs j
 WHERE (j.status IN ('running','queued') OR public.import_job_auto_recoverable(j.status,j.checkpoint))
 AND j.checkpoint->>'execution'='external'
 AND (j.status='running' OR NOT EXISTS(SELECT 1 FROM public.broker_import_jobs active WHERE active.created_by=j.created_by AND active.status='running' AND active.id<>j.id))
 AND (j.lease_until IS NULL OR j.lease_until<now())
 AND LEAST(CASE WHEN jsonb_typeof(j.checkpoint->'waitUntil')='number' THEN (j.checkpoint->>'waitUntil')::numeric ELSE 0 END,extract(epoch FROM j.updated_at)*1000+180000)<=extract(epoch FROM clock_timestamp())*1000
 AND public.has_role(j.created_by,'super_admin') AND NOT EXISTS(SELECT 1 FROM public.demo_view_accounts d WHERE d.user_id=j.created_by)
 ORDER BY j.created_at,j.id LIMIT 1 FOR UPDATE OF j SKIP LOCKED;
 IF NOT FOUND THEN RETURN; END IF;
 RETURN QUERY UPDATE public.broker_import_jobs SET status='running',lease_token=gen_random_uuid(),lease_until=now()+interval '180 seconds',step_started_at=now(),updated_at=now(),stage=COALESCE(checkpoint->>'phase','scanning'),checkpoint=checkpoint||jsonb_build_object('workerId',_worker,'workerHeartbeatAt',now(),'autoContinue',true,'pauseReason',NULL)||CASE WHEN j.status='paused' OR j.lease_until<now() THEN jsonb_build_object('autoRecoveredAt',now()) ELSE '{}'::jsonb END WHERE id=j.id RETURNING *;
END $$;
REVOKE ALL ON FUNCTION public.claim_external_import_job(text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.claim_external_import_job(text) TO service_role;

CREATE OR REPLACE FUNCTION public.start_selected_broker_whatsapp_batch(_actor uuid, _brokers uuid[]) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE b uuid;
BEGIN
 IF auth.role() IS DISTINCT FROM 'service_role' OR NOT public.has_role(_actor,'super_admin') OR EXISTS(SELECT 1 FROM public.demo_view_accounts WHERE user_id=_actor) OR cardinality(_brokers) NOT BETWEEN 1 AND 5000 THEN RAISE EXCEPTION 'forbidden' USING ERRCODE='42501'; END IF;
 PERFORM pg_advisory_xact_lock(hashtext('broker_whatsapp_selected:'||_actor::text));
 SELECT id INTO b FROM public.broker_whatsapp_batches WHERE created_by=_actor AND status='running' ORDER BY created_at DESC LIMIT 1 FOR UPDATE;
 IF b IS NULL THEN INSERT INTO public.broker_whatsapp_batches(created_by,persistent) VALUES(_actor,true) RETURNING id INTO b; END IF;
 INSERT INTO public.broker_whatsapp_jobs(broker_id,workspace_owner_id,listing_id,source_url,created_by,batch_id)
 SELECT o.user_id,o.user_id,l.id,l.source_url,_actor,b FROM public.admin_broker_onboarding o
 JOIN LATERAL(SELECT id,source_url FROM public.listings WHERE user_id=o.user_id AND workspace_owner_id=o.user_id AND source='yad2' AND source_url ~ '^https://www\.yad2\.co\.il/realestate/item/[a-zA-Z0-9]+(\?.*)?$' ORDER BY created_at DESC,id LIMIT 1) l ON true
 WHERE o.user_id=ANY(_brokers) AND o.import_source IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public.user_roles WHERE user_id=o.user_id AND role::text IN('developer','marketing_company'))
 AND (o.imported_license_number IS NOT NULL OR EXISTS(SELECT 1 FROM public.user_roles WHERE user_id=o.user_id AND role::text IN('agent','lead_agent','managing_broker','junior_agent')))
 AND NOT EXISTS(SELECT 1 FROM public.demo_view_accounts WHERE user_id=o.user_id) AND NOT EXISTS(SELECT 1 FROM public.broker_whatsapp_contacts WHERE broker_id=o.user_id)
 AND NOT EXISTS(SELECT 1 FROM public.broker_whatsapp_jobs WHERE broker_id=o.user_id AND status IN('pending','running','retry'))
 AND NOT EXISTS(SELECT 1 FROM public.broker_wa_scanner_jobs WHERE broker_id=o.user_id AND status IN('pending_source','reading_source','ready','sending','awaiting_reply')) ON CONFLICT DO NOTHING;
 UPDATE public.broker_whatsapp_batches SET enqueue_finished=true,status=CASE WHEN EXISTS(SELECT 1 FROM public.broker_whatsapp_jobs WHERE batch_id=b) THEN 'running' ELSE 'completed' END,updated_at=now() WHERE id=b;
 INSERT INTO public.audit_logs(actor_id,action,target_table,target_id,details) VALUES(_actor,'broker_whatsapp_selected_batch_start','broker_whatsapp_batches',b::text,jsonb_build_object('selected',cardinality(_brokers)));
 RETURN b;
END $$;
REVOKE ALL ON FUNCTION public.start_selected_broker_whatsapp_batch(uuid,uuid[]) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.start_selected_broker_whatsapp_batch(uuid,uuid[]) TO service_role;

CREATE OR REPLACE FUNCTION public.queue_imported_broker_whatsapp_discovery() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE actor uuid;
BEGIN
 IF NEW.user_id IS DISTINCT FROM NEW.workspace_owner_id OR NEW.source IS DISTINCT FROM 'yad2' OR NEW.source_url IS NULL OR NEW.source_url !~ '^https://www\.yad2\.co\.il/realestate/item/[a-zA-Z0-9]+(\?.*)?$' THEN RETURN NEW; END IF;
 SELECT o.created_by INTO actor FROM public.admin_broker_onboarding o WHERE o.user_id=NEW.workspace_owner_id AND o.import_source IS NOT NULL AND public.has_role(o.created_by,'super_admin')
 AND (o.imported_license_number IS NOT NULL OR EXISTS(SELECT 1 FROM public.user_roles r WHERE r.user_id=o.user_id AND r.role::text IN('agent','lead_agent','managing_broker','junior_agent')));
 IF actor IS NULL OR EXISTS(SELECT 1 FROM public.demo_view_accounts d WHERE d.user_id IN(actor,NEW.workspace_owner_id)) OR EXISTS(SELECT 1 FROM public.user_roles r WHERE r.user_id=NEW.workspace_owner_id AND r.role::text IN('developer','marketing_company')) OR EXISTS(SELECT 1 FROM public.broker_whatsapp_contacts c WHERE c.broker_id=NEW.workspace_owner_id) THEN RETURN NEW; END IF;
 INSERT INTO public.broker_whatsapp_jobs(broker_id,workspace_owner_id,listing_id,source_url,created_by) VALUES(NEW.workspace_owner_id,NEW.workspace_owner_id,NEW.id,NEW.source_url,actor) ON CONFLICT DO NOTHING;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.queue_imported_broker_whatsapp_discovery() FROM PUBLIC,anon,authenticated;
DROP TRIGGER IF EXISTS queue_imported_broker_whatsapp_discovery ON public.listings;
CREATE TRIGGER queue_imported_broker_whatsapp_discovery AFTER INSERT OR UPDATE OF source,source_url,user_id,workspace_owner_id ON public.listings FOR EACH ROW EXECUTE FUNCTION public.queue_imported_broker_whatsapp_discovery();

CREATE OR REPLACE FUNCTION public.assign_verified_broker_gender() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE broker uuid;
BEGIN
 broker:=CASE WHEN TG_TABLE_NAME='profiles' THEN NEW.id ELSE NEW.user_id END;
 IF TG_TABLE_NAME='profiles' AND NEW.locked_broker_name IS NULL THEN RETURN NEW; END IF;
 IF TG_TABLE_NAME='broker_license_verifications' AND NEW.verified_at IS NULL THEN RETURN NEW; END IF;
 UPDATE public.profiles p SET gender=g.guess FROM (SELECT public.guess_gender_from_name((SELECT full_name FROM public.profiles WHERE id=broker)) AS guess) g WHERE p.id=broker AND p.gender IS NULL AND g.guess IS NOT NULL;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.assign_verified_broker_gender() FROM PUBLIC,anon,authenticated;
DROP TRIGGER IF EXISTS assign_verified_broker_gender_profile ON public.profiles;
CREATE TRIGGER assign_verified_broker_gender_profile AFTER UPDATE OF locked_broker_name,full_name ON public.profiles FOR EACH ROW EXECUTE FUNCTION public.assign_verified_broker_gender();
DROP TRIGGER IF EXISTS assign_verified_broker_gender_license ON public.broker_license_verifications;
CREATE TRIGGER assign_verified_broker_gender_license AFTER INSERT OR UPDATE OF verified_at,user_id,license_number ON public.broker_license_verifications FOR EACH ROW EXECUTE FUNCTION public.assign_verified_broker_gender();
DROP TRIGGER IF EXISTS assign_verified_broker_gender_approval ON public.admin_approved_broker_licenses;
CREATE TRIGGER assign_verified_broker_gender_approval AFTER INSERT OR UPDATE ON public.admin_approved_broker_licenses FOR EACH ROW EXECUTE FUNCTION public.assign_verified_broker_gender();

ALTER TABLE public.broker_wa_scanner_settings DROP CONSTRAINT broker_wa_scanner_settings_daily_cap_check;
ALTER TABLE public.broker_wa_scanner_settings ADD CONSTRAINT broker_wa_scanner_settings_daily_cap_check CHECK(daily_cap BETWEEN 1 AND 500);
