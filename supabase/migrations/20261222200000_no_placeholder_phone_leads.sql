-- A client card never gets a placeholder phone (all zeros) or a WhatsApp hidden-number id (@lid, 14+ digits).
-- Such a card with the name of an existing client in the same workspace is not created: the existing card stays the one card.
CREATE OR REPLACE FUNCTION public.is_placeholder_lead_phone(_phone text)
RETURNS boolean LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE WHEN _phone IS NULL THEN false ELSE
    (regexp_replace(_phone, '\D', '', 'g') <> '' AND regexp_replace(regexp_replace(_phone, '\D', '', 'g'), '^(972)?0*', '') = '')
    OR length(regexp_replace(_phone, '\D', '', 'g')) >= 14 END
$$;

CREATE OR REPLACE FUNCTION public.trg_lead_no_placeholder_phone()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _ws uuid;
BEGIN
  IF NOT public.is_placeholder_lead_phone(NEW.phone_number) THEN RETURN NEW; END IF;
  IF TG_OP = 'UPDATE' THEN
    -- Keep the real number the card already has.
    NEW.phone_number := CASE WHEN public.is_placeholder_lead_phone(OLD.phone_number) THEN NULL ELSE OLD.phone_number END;
    RETURN NEW;
  END IF;
  NEW.phone_number := NULL;
  _ws := COALESCE(NEW.workspace_owner_id, NEW.assigned_to);
  IF _ws IS NOT NULL AND btrim(COALESCE(NEW.full_name, '')) <> '' AND EXISTS (
    SELECT 1 FROM public.leads l
    WHERE COALESCE(l.workspace_owner_id, l.assigned_to) = _ws
      AND lower(btrim(l.full_name)) = lower(btrim(NEW.full_name))) THEN
    RETURN NULL; -- the client already has a card in this workspace
  END IF;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS lead_no_placeholder_phone ON public.leads;
CREATE TRIGGER lead_no_placeholder_phone BEFORE INSERT OR UPDATE OF phone_number ON public.leads
  FOR EACH ROW EXECUTE FUNCTION public.trg_lead_no_placeholder_phone();

-- One time: merge existing placeholder-phone cards into the same-name card with a real phone in the same workspace.
DO $$
DECLARE r record; _target uuid;
BEGIN
  FOR r IN SELECT id, full_name, COALESCE(workspace_owner_id, assigned_to) AS ws FROM public.leads
           WHERE public.is_placeholder_lead_phone(phone_number) AND COALESCE(is_demo, false) = false LOOP
    BEGIN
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
      VALUES (r.ws, 'placeholder_phone_lead_merged', 'leads', r.id::text,
        jsonb_build_object('full_name', r.full_name, 'merged_into', _target));
      PERFORM public.merge_lead_into(r.id, _target);
    EXCEPTION WHEN OTHERS THEN RAISE WARNING 'placeholder lead % not merged: %', r.id, SQLERRM; END;
  END LOOP;
END $$;

NOTIFY pgrst, 'reload schema';
INSERT INTO public.deploy_migrations_applied(name) VALUES ('20261222200000_no_placeholder_phone_leads') ON CONFLICT DO NOTHING;
