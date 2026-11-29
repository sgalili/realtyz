DO $$ DECLARE definition text; BEGIN
 SELECT pg_get_functiondef('public.claim_personal_wa_job(text)'::regprocedure) INTO definition;
 EXECUTE replace(definition,'claimed_by=gen_random_uuid()::text','claimed_by=gen_random_uuid()');
 SELECT pg_get_functiondef('public.finish_personal_wa_job(uuid,text,text,text)'::regprocedure) INTO definition;
 EXECUTE replace(definition,'claimed_by=_claim','claimed_by::text=_claim');
END $$;