DO $migration$ DECLARE body text; BEGIN
 SELECT pg_get_functiondef('public.fb_prepare_cloud_group_post(uuid)'::regprocedure) INTO body;
 EXECUTE replace(body,$old$SET status='failed',last_error=$old$,$new$SET status='failed',publication_status='failed',last_error=$new$);
 SELECT pg_get_functiondef('public.resume_group_posting(uuid)'::regprocedure) INTO body;
 IF position('WHERE l.rn = 1' in body)=0 THEN RAISE EXCEPTION 'unexpected_resume_definition'; END IF;
 body:=replace(body,'WHERE l.rn = 1',$filter$WHERE l.rn = 1 AND l.runner='cloud' AND l.last_error IS DISTINCT FROM 'manual_review_required' AND coalesce(l.payload->>'manual_review_required','false')<>'true'$filter$);
 body:=replace(body,$old$SET status='pending', claimed_by=NULL$old$,$new$SET status='pending', publication_status='pending_time_bank', claimed_by=NULL$new$);
 EXECUTE body;
END $migration$;