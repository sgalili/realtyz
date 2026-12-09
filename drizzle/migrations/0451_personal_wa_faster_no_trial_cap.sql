DO $mig$
DECLARE d text; f text;
BEGIN
  FOREACH f IN ARRAY ARRAY['enqueue_personal_wa_campaign','claim_personal_wa_job','finish_personal_wa_job','personal_wa_access'] LOOP
    SELECT pg_get_functiondef(p.oid) INTO d FROM pg_proc p WHERE p.pronamespace='public'::regnamespace AND p.proname=f LIMIT 1;
    IF d IS NULL THEN CONTINUE; END IF;
    d:=replace(d,'n>10 OR','n>25 OR');
    d:=replace(d,'Maximum 10 targets per launch','Maximum 25 targets per launch');
    d:=replace(d,'+n>20 THEN RAISE EXCEPTION ''Maximum 20 queued targets''','+n>100 THEN RAISE EXCEPTION ''Maximum 100 queued targets''');
    d:=replace(d,'secs=>120+floor(random()*181)::integer','secs=>20+floor(random()*41)::integer');
    d:=replace(d,'next_batch_at=slot+interval ''30 minutes''','next_batch_at=slot+interval ''5 minutes''');
    d:=replace(d,'s.attempts>=20','s.attempts>=100');
    d:=replace(d,'t.activated_at IS NULL OR t.messages_used>=25','t.activated_at IS NULL');
    EXECUTE d;
  END LOOP;
END $mig$;
ALTER TABLE public.personal_whatsapp_trials DROP CONSTRAINT IF EXISTS personal_whatsapp_trials_messages_used_check;
ALTER TABLE public.personal_whatsapp_trials ADD CONSTRAINT personal_whatsapp_trials_messages_used_check CHECK (messages_used >= 0);