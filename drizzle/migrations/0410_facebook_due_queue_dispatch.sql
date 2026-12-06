CREATE OR REPLACE FUNCTION public.monitor_distribution_queue() RETURNS integer LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$ SELECT count(*)::integer FROM (SELECT id FROM public.campaign_activity_queue WHERE activity_type='fb_group_post' AND runner='cloud' AND status='pending' AND scheduled_for<=now() AND last_error IS DISTINCT FROM 'manual_review_required' AND coalesce(payload->>'manual_review_required','false')<>'true' LIMIT 100) due $$;
REVOKE ALL ON FUNCTION public.monitor_distribution_queue() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.monitor_distribution_queue() TO service_role;
DO $migration$ DECLARE body text; BEGIN
 SELECT pg_get_functiondef('public.fb_prepare_cloud_group_post(uuid)'::regprocedure) INTO body;
 IF position(E' PERFORM public.fb_rebalance_group_pool(q.workspace_owner_id);\n listing_key' in body)=0 THEN RAISE EXCEPTION 'unexpected_prepare_definition'; END IF;
 body:=replace(body,E' PERFORM public.fb_rebalance_group_pool(q.workspace_owner_id);\n listing_key',$branch$
 IF q.payload->>'e2e_test'='true' THEN
   IF NOT EXISTS(SELECT 1 FROM public.user_roles WHERE user_id=q.created_by AND role='super_admin') THEN
     UPDATE public.campaign_activity_queue SET status='failed',last_error='super_admin_test_required' WHERE id=q.id; RETURN false;
   END IF;
   SELECT * INTO g FROM public.fb_user_groups WHERE workspace_owner_id=q.workspace_owner_id AND (id::text=q.target_ref OR public.fb_group_key(group_id)=public.fb_group_key(q.target_ref)) AND group_url=q.payload->>'group_url' AND (NOT (q.payload ? 'page_id') OR page_id IS NOT DISTINCT FROM nullif(q.payload->>'page_id','')) LIMIT 1;
   IF g.id IS NULL OR g.is_blocked OR NOT g.is_selected THEN
     UPDATE public.campaign_activity_queue SET status='failed',last_error='test_group_unavailable' WHERE id=q.id; RETURN false;
   END IF;
   IF g.cooldown_until>now() THEN
     UPDATE public.campaign_activity_queue SET scheduled_for=g.cooldown_until,last_error='group_cooldown' WHERE id=q.id; RETURN false;
   END IF;
   UPDATE public.campaign_activity_queue SET target_ref=g.group_id,payload=payload||jsonb_build_object('page_id',g.page_id) WHERE id=q.id;
   RETURN true;
 END IF;
 PERFORM public.fb_rebalance_group_pool(q.workspace_owner_id);
 listing_key$branch$);
 EXECUTE body;
 SELECT pg_get_functiondef('public.fb_claim_cloud_group_post(uuid)'::regprocedure) INTO body;
 IF position('cloud_attempts=coalesce(cloud_attempts,0)+1' in body)=0 THEN RAISE EXCEPTION 'unexpected_claim_definition'; END IF;
 body:=replace(body,$old$IF q.id IS NULL OR q.status<>'pending' OR q.runner<>'cloud' THEN RETURN false; END IF;$old$,$new$IF q.id IS NULL OR q.activity_type<>'fb_group_post' OR q.status<>'pending' OR q.runner<>'cloud' OR q.scheduled_for>now() OR q.last_error='manual_review_required' OR q.payload->>'manual_review_required'='true' THEN RETURN false; END IF;$new$);
 body:=replace(body,'cloud_attempts=coalesce(cloud_attempts,0)+1','cloud_attempts=coalesce(cloud_attempts,0)+1,attempts=coalesce(attempts,0)+1,publication_status=NULL');
 EXECUTE body;
END $migration$;
REVOKE ALL ON FUNCTION public.fb_prepare_cloud_group_post(uuid),public.fb_claim_cloud_group_post(uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.fb_prepare_cloud_group_post(uuid),public.fb_claim_cloud_group_post(uuid) TO service_role;