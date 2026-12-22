-- 1) A placeholder phone is any number whose subscriber part is zeros (050-0000000, 0000000000, 972500000000),
--    or a WhatsApp hidden-number id (14+ digits). Such a card is never created next to a same-name card.
CREATE OR REPLACE FUNCTION public.is_placeholder_lead_phone(_phone text)
RETURNS boolean LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE WHEN _phone IS NULL THEN false ELSE
    regexp_replace(_phone, '\D', '', 'g') <> '' AND (
      regexp_replace(regexp_replace(_phone, '\D', '', 'g'), '^(972)?0*', '') ~ '^(5[0-9]|7[0-9]|[2-9])0{7}$'
      OR regexp_replace(regexp_replace(_phone, '\D', '', 'g'), '^(972)?0*', '') = ''
      OR length(regexp_replace(_phone, '\D', '', 'g')) >= 14)
  END
$$;

-- 2) One time: merge existing placeholder-phone cards into the same-name card with a real phone (same workspace).
DO $$
DECLARE r record; _target uuid;
BEGIN
  FOR r IN SELECT id, full_name, COALESCE(workspace_owner_id, assigned_to) AS ws FROM public.leads
           WHERE public.is_placeholder_lead_phone(phone_number) AND COALESCE(is_demo, false) = false
             AND full_name NOT LIKE '[דוגמה]%' LOOP
    BEGIN
      _target := NULL;
      SELECT l.id INTO _target FROM public.leads l
      WHERE l.id <> r.id AND COALESCE(l.workspace_owner_id, l.assigned_to) = r.ws
        AND btrim(COALESCE(r.full_name, '')) <> '' AND lower(btrim(l.full_name)) = lower(btrim(r.full_name))
        AND l.phone_number IS NOT NULL AND NOT public.is_placeholder_lead_phone(l.phone_number)
      ORDER BY l.created_at LIMIT 1;
      IF _target IS NULL THEN
        UPDATE public.leads SET phone_number = NULL WHERE id = r.id;
        CONTINUE;
      END IF;
      UPDATE public.lead_listings ll SET lead_id = _target WHERE ll.lead_id = r.id
        AND NOT EXISTS (SELECT 1 FROM public.lead_listings x WHERE x.lead_id = _target AND x.listing_id = ll.listing_id);
      BEGIN UPDATE public.scheduled_items SET lead_id = _target WHERE lead_id = r.id; EXCEPTION WHEN undefined_table OR undefined_column THEN NULL; END;
      BEGIN UPDATE public.personal_whatsapp_message_log SET lead_id = _target WHERE lead_id = r.id; EXCEPTION WHEN undefined_table OR undefined_column THEN NULL; END;
      BEGIN UPDATE public.lead_whatsapp_scans SET lead_id = _target WHERE lead_id = r.id; EXCEPTION WHEN undefined_table OR undefined_column THEN NULL; END;
      INSERT INTO public.audit_logs(actor_id, action, target_table, target_id, details)
      VALUES (r.ws, 'placeholder_phone_lead_merged', 'leads', r.id::text, jsonb_build_object('full_name', r.full_name, 'merged_into', _target));
      PERFORM public.merge_lead_into(r.id, _target);
      -- The duplicate card is gone for good, whatever merge_lead_into keeps.
      DELETE FROM public.leads WHERE id = r.id;
    EXCEPTION WHEN OTHERS THEN RAISE WARNING 'placeholder lead % not merged: %', r.id, SQLERRM; END;
  END LOOP;
END $$;

-- 3) Client photos: every 30 minutes, photos still on a temporary WhatsApp link are copied to our storage
--    (or fetched again when the link expired). Read only towards WhatsApp, never sends a message.
DO $$ BEGIN PERFORM cron.unschedule('lead-photos-refresh'); EXCEPTION WHEN OTHERS THEN NULL; END $$;
SELECT cron.schedule('lead-photos-refresh', '*/30 * * * *', $$SELECT net.http_post(
  url := 'https://gvylyghwfysvydygqdtf.supabase.co/functions/v1/fetch-wa-avatars',
  headers := public.internal_call_headers(),
  body := jsonb_build_object('action', 'refresh_stale', 'limit', 60));$$);

NOTIFY pgrst, 'reload schema';
INSERT INTO public.deploy_migrations_applied(name) VALUES ('20261223000000_lead_photos_and_placeholder_phones') ON CONFLICT DO NOTHING;
