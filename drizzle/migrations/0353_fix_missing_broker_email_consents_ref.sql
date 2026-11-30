DO $$
DECLARE f text; d text;
BEGIN
  FOREACH f IN ARRAY ARRAY['public.track_import_invitation_state()','public.queue_import_invitation_followup(uuid)'] LOOP
    d := pg_get_functiondef(f::regprocedure);
    d := regexp_replace(d, '\s*OR EXISTS\(SELECT 1 FROM public\.broker_email_consents c WHERE c\.broker_id=[A-Za-z_.]+ AND c\.last_clicked_at IS NOT NULL\)', '', 'g');
    IF d ILIKE '%broker_email_consents%' THEN RAISE EXCEPTION 'pattern not removed in %', f; END IF;
    EXECUTE d;
  END LOOP;
END $$;