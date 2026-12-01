DO $$ DECLARE definition text; BEGIN
 SELECT pg_get_functiondef('public.broker_nonresponse_job_eligible(text)'::regprocedure) INTO definition;
 definition:=replace(definition,'o.first_login_at IS NULL','o.first_login_at IS NULL AND o.invitation_clicked_at IS NULL');
 EXECUTE definition;
END $$;