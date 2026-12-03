CREATE OR REPLACE FUNCTION public.queue_buyer_search() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE job uuid;
BEGIN
 -- Edits to a buyer's details never start matching on their own; the broker re-runs it with the matching button.
 IF TG_OP <> 'INSERT' THEN RETURN NEW; END IF;
 IF NEW.is_demo IS TRUE OR (NEW.preferences->>'lead_kind') IS DISTINCT FROM 'buyer' OR NEW.workspace_owner_id IS NULL THEN RETURN NEW; END IF;
 IF NOT EXISTS (SELECT 1 FROM public.get_public_platform_settings() s WHERE s.platform_mode='brokers_only') THEN RETURN NEW; END IF;
 INSERT INTO public.buyer_search_jobs(workspace_owner_id,lead_id,buyer_name,criteria) VALUES(NEW.workspace_owner_id,NEW.id,coalesce(NEW.full_name,''),coalesce(NEW.preferences,'{}') || jsonb_strip_nulls(jsonb_build_object('city',NEW.city,'neighborhood',NEW.neighborhood,'address',NEW.address,'deal_type',NEW.deal_type))) RETURNING id INTO job;
 PERFORM net.http_post(url:='https://toraff.co.il/api/public/buyer-search/run',headers:=public.internal_call_headers(),body:=jsonb_build_object('job_id',job),timeout_milliseconds:=120000);
 RETURN NEW;
END $$;