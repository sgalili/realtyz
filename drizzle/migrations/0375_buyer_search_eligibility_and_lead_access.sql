CREATE OR REPLACE FUNCTION public.queue_buyer_search() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE job uuid;
BEGIN
 IF NEW.is_demo IS TRUE OR (NEW.preferences->>'lead_kind') IS DISTINCT FROM 'buyer' OR NEW.workspace_owner_id IS NULL THEN RETURN NEW; END IF;
 IF NOT EXISTS (SELECT 1 FROM public.get_public_platform_settings() s WHERE s.platform_mode='brokers_only') THEN RETURN NEW; END IF;
 IF TG_OP='UPDATE' AND NEW.preferences IS NOT DISTINCT FROM OLD.preferences AND NEW.city IS NOT DISTINCT FROM OLD.city AND NEW.neighborhood IS NOT DISTINCT FROM OLD.neighborhood AND NEW.address IS NOT DISTINCT FROM OLD.address AND NEW.deal_type IS NOT DISTINCT FROM OLD.deal_type THEN RETURN NEW; END IF;
 UPDATE public.buyer_search_jobs SET status='cancelled',updated_at=now() WHERE lead_id=NEW.id AND workspace_owner_id=NEW.workspace_owner_id AND status IN ('queued','searching');
 INSERT INTO public.buyer_search_jobs(workspace_owner_id,lead_id,buyer_name,criteria) VALUES(NEW.workspace_owner_id,NEW.id,coalesce(NEW.full_name,''),coalesce(NEW.preferences,'{}') || jsonb_strip_nulls(jsonb_build_object('city',NEW.city,'neighborhood',NEW.neighborhood,'address',NEW.address,'deal_type',NEW.deal_type))) RETURNING id INTO job;
 PERFORM net.http_post(url:='https://toraff.co.il/api/public/buyer-search/run',headers:=public.internal_call_headers(),body:=jsonb_build_object('job_id',job),timeout_milliseconds:=120000);
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.queue_buyer_search() FROM PUBLIC,anon,authenticated;
ALTER POLICY "Active workspace reads buyer searches" ON public.buyer_search_jobs USING(public.ws_current_access(workspace_owner_id) AND EXISTS(SELECT 1 FROM public.leads l WHERE l.id=lead_id AND l.workspace_owner_id=buyer_search_jobs.workspace_owner_id));