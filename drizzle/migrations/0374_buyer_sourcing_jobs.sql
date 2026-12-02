CREATE TABLE public.buyer_search_jobs (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), workspace_owner_id uuid NOT NULL,
 lead_id uuid NOT NULL REFERENCES public.leads(id) ON DELETE CASCADE,
 buyer_name text NOT NULL DEFAULT '', criteria jsonb NOT NULL,
 status text NOT NULL DEFAULT 'queued' CHECK (status IN ('queued','searching','complete','partial','failed','cancelled')),
 step text NOT NULL DEFAULT 'ממתין לחיפוש', sources jsonb NOT NULL DEFAULT '[]', matches jsonb NOT NULL DEFAULT '[]',
 scanned_count integer NOT NULL DEFAULT 0, matched_count integer NOT NULL DEFAULT 0,
 lease_until timestamptz, error text, created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.buyer_search_jobs TO authenticated;
GRANT ALL ON public.buyer_search_jobs TO service_role;
ALTER TABLE public.buyer_search_jobs ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Active workspace reads buyer searches" ON public.buyer_search_jobs FOR SELECT TO authenticated USING (public.ws_current_access(workspace_owner_id));
CREATE INDEX buyer_search_jobs_workspace_created ON public.buyer_search_jobs(workspace_owner_id,created_at DESC);
CREATE INDEX buyer_search_jobs_lead_created ON public.buyer_search_jobs(lead_id,created_at DESC);
CREATE OR REPLACE FUNCTION public.queue_buyer_search() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE job uuid;
BEGIN
 IF NEW.is_demo IS TRUE OR NEW.preferences->>'lead_kind' <> 'buyer' OR NEW.workspace_owner_id IS NULL THEN RETURN NEW; END IF;
 IF NOT EXISTS (SELECT 1 FROM public.get_public_platform_settings() s WHERE s.platform_mode='brokers_only') THEN RETURN NEW; END IF;
 IF TG_OP='UPDATE' AND NEW.preferences IS NOT DISTINCT FROM OLD.preferences AND NEW.city IS NOT DISTINCT FROM OLD.city AND NEW.neighborhood IS NOT DISTINCT FROM OLD.neighborhood AND NEW.address IS NOT DISTINCT FROM OLD.address AND NEW.deal_type IS NOT DISTINCT FROM OLD.deal_type THEN RETURN NEW; END IF;
 UPDATE public.buyer_search_jobs SET status='cancelled',updated_at=now() WHERE lead_id=NEW.id AND workspace_owner_id=NEW.workspace_owner_id AND status IN ('queued','searching');
 INSERT INTO public.buyer_search_jobs(workspace_owner_id,lead_id,buyer_name,criteria) VALUES(NEW.workspace_owner_id,NEW.id,coalesce(NEW.full_name,''),coalesce(NEW.preferences,'{}') || jsonb_strip_nulls(jsonb_build_object('city',NEW.city,'neighborhood',NEW.neighborhood,'address',NEW.address,'deal_type',NEW.deal_type))) RETURNING id INTO job;
 PERFORM net.http_post(url:='https://toraff.co.il/api/public/buyer-search/run',headers:=public.internal_call_headers(),body:=jsonb_build_object('job_id',job),timeout_milliseconds:=120000);
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.queue_buyer_search() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER buyer_search_on_save AFTER INSERT OR UPDATE OF preferences,city,neighborhood,address,deal_type ON public.leads FOR EACH ROW EXECUTE FUNCTION public.queue_buyer_search();
CREATE OR REPLACE FUNCTION public.claim_buyer_search(_id uuid) RETURNS SETOF public.buyer_search_jobs LANGUAGE sql SECURITY DEFINER SET search_path=public AS $$
 UPDATE public.buyer_search_jobs SET status='searching',step='סורקת נכסים',lease_until=now()+interval '3 minutes',updated_at=now()
 WHERE id=_id AND (status='queued' OR (status='searching' AND lease_until<now())) RETURNING *;
$$;
REVOKE ALL ON FUNCTION public.claim_buyer_search(uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.claim_buyer_search(uuid) TO service_role;