-- Run with a privileged managed connection; every mutation is rolled back.
BEGIN;
SELECT set_config('request.jwt.claim.role','service_role',true);
DO $$
DECLARE actor uuid; source uuid := '15354968-70d9-4c10-87c3-d4c30931096f'; result text; child uuid; claimed uuid; child_status text;
BEGIN
 SELECT created_by INTO actor FROM public.broker_import_jobs WHERE id=source;
 IF actor IS NULL THEN RAISE EXCEPTION 'repeat test source missing'; END IF;
 UPDATE public.broker_import_jobs SET repeat_enabled=false;
 UPDATE public.broker_import_jobs SET status='completed',stage='completed',lease_token=NULL,lease_until=NULL WHERE status IN('running','paused','queued');
 UPDATE public.broker_import_jobs SET repeat_enabled=true,error=NULL WHERE id=source;
 result:=public.spawn_repeated_import((SELECT j FROM public.broker_import_jobs j WHERE j.id=source));
 IF result<>'started' THEN RAISE EXCEPTION 'repeat successor was not started: %',result; END IF;
 SELECT id,status INTO child,child_status FROM public.broker_import_jobs WHERE repeat_parent_id=source;
 IF child IS NULL OR child_status<>'queued' THEN RAISE EXCEPTION 'repeat successor is not queued'; END IF;
 UPDATE public.broker_import_jobs SET checkpoint=checkpoint-'waitUntil' WHERE id=child;
 SELECT id INTO claimed FROM public.claim_external_import_job('repeat-verification') WHERE id=child;
 IF claimed IS NULL THEN RAISE EXCEPTION 'queued repeat successor was not claimable'; END IF;
END $$;
ROLLBACK;

BEGIN;
DO $$
DECLARE target uuid; expected text; actual text;
BEGIN
 SELECT id,public.guess_gender_from_name(full_name) INTO target,expected FROM public.profiles WHERE locked_broker_name IS NOT NULL AND gender IS NOT NULL AND public.guess_gender_from_name(full_name) IS NOT NULL LIMIT 1;
 IF target IS NULL THEN RAISE EXCEPTION 'gender verification target missing'; END IF;
 UPDATE public.profiles SET gender=NULL WHERE id=target;
 UPDATE public.profiles SET locked_broker_name=locked_broker_name WHERE id=target;
 SELECT gender INTO actual FROM public.profiles WHERE id=target;
 IF actual IS DISTINCT FROM expected THEN RAISE EXCEPTION 'automatic gender was not assigned after verification'; END IF;
END $$;
ROLLBACK;
