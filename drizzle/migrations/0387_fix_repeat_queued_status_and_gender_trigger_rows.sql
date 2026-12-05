ALTER TABLE public.broker_import_jobs DROP CONSTRAINT broker_import_jobs_status_check;
ALTER TABLE public.broker_import_jobs ADD CONSTRAINT broker_import_jobs_status_check CHECK(status IN('running','queued','paused','completed','failed'));

CREATE OR REPLACE FUNCTION public.assign_verified_broker_gender() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE broker uuid; row_data jsonb:=to_jsonb(NEW);
BEGIN
 broker:=(row_data->>CASE WHEN TG_TABLE_NAME='profiles' THEN 'id' ELSE 'user_id' END)::uuid;
 IF broker IS NULL THEN RETURN NEW; END IF;
 IF TG_TABLE_NAME='profiles' AND (row_data->>'locked_broker_name') IS NULL THEN RETURN NEW; END IF;
 IF TG_TABLE_NAME='broker_license_verifications' AND (row_data->>'verified_at') IS NULL THEN RETURN NEW; END IF;
 UPDATE public.profiles p SET gender=g.guess FROM (SELECT public.guess_gender_from_name((SELECT full_name FROM public.profiles WHERE id=broker)) AS guess) g WHERE p.id=broker AND p.gender IS NULL AND g.guess IS NOT NULL;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.assign_verified_broker_gender() FROM PUBLIC,anon,authenticated;
