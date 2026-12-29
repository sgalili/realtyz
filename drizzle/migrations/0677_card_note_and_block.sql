-- From any task or client card: a written note, and a block so Rita (and every send) never contacts this person again.
CREATE OR REPLACE FUNCTION public.card_can_manage(_lead uuid, _user uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT public.has_role(auth.uid(), 'super_admin'::public.app_role)
      OR (_lead IS NOT NULL AND EXISTS (SELECT 1 FROM public.leads l WHERE l.id = _lead AND l.workspace_owner_id = auth.uid()))
$$;

CREATE OR REPLACE FUNCTION public.add_card_note(_lead uuid, _user uuid, _note text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE _line text := to_char(now() AT TIME ZONE 'Asia/Jerusalem', 'DD.MM HH24:MI') || ' ' || left(btrim(coalesce(_note,'')), 1000);
BEGIN
  IF btrim(coalesce(_note,'')) = '' THEN RETURN false; END IF;
  IF NOT public.card_can_manage(_lead, _user) THEN RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501'; END IF;
  IF _lead IS NOT NULL THEN
    UPDATE public.leads SET notes = CASE WHEN coalesce(notes,'') = '' THEN _line ELSE _line || E'\n' || notes END WHERE id = _lead;
  ELSIF _user IS NOT NULL AND public.has_role(auth.uid(), 'super_admin'::public.app_role) THEN
    INSERT INTO public.admin_account_notes(user_id, note, updated_by, updated_at, completed)
    VALUES (_user, _line, auth.uid(), now(), false)
    ON CONFLICT (user_id) DO UPDATE SET note = _line || E'\n' || coalesce(admin_account_notes.note,''), updated_by = auth.uid(), updated_at = now(), completed = false;
  ELSE RETURN false; END IF;
  RETURN true;
END $$;

CREATE OR REPLACE FUNCTION public.block_card_contact(_lead uuid, _user uuid, _reason text)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE _ph text; _n integer := 0; _why text := left(coalesce(nullif(btrim(_reason),''), 'חסימה ידנית מהכרטיס'), 300);
BEGIN
  IF NOT public.card_can_manage(_lead, _user) THEN RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501'; END IF;
  IF _lead IS NOT NULL THEN
    SELECT phone_number INTO _ph FROM public.leads WHERE id = _lead;
    IF public.suppress_contact(NULL, _ph, 'manual_block', _why, 'card:' || _lead::text) THEN _n := _n + 1; END IF;
    UPDATE public.leads SET rita_mode = 'off', ai_autopilot = false,
           notes = to_char(now() AT TIME ZONE 'Asia/Jerusalem','DD.MM HH24:MI') || ' נחסם: ' || _why || CASE WHEN coalesce(notes,'') = '' THEN '' ELSE E'\n' || notes END
     WHERE id = _lead;
  ELSIF _user IS NOT NULL AND public.has_role(auth.uid(), 'super_admin'::public.app_role)
        AND NOT public.has_role(_user, 'super_admin'::public.app_role) THEN
    FOR _ph IN
      SELECT p.phone FROM public.profiles p WHERE p.id = _user AND p.phone IS NOT NULL
      UNION SELECT c.whatsapp_phone FROM public.broker_whatsapp_contacts c WHERE c.broker_id = _user AND c.whatsapp_phone IS NOT NULL
    LOOP
      IF public.suppress_contact(_user, _ph, 'manual_block', _why, 'card:' || _user::text) THEN _n := _n + 1; END IF;
    END LOOP;
    UPDATE public.broker_outreach_journeys SET opted_out_at = coalesce(opted_out_at, now()), enabled = false, cancel_requested_at = coalesce(cancel_requested_at, now()) WHERE broker_id = _user;
    UPDATE public.rita_scheduled_invites SET status = 'cancelled', result = jsonb_build_object('reason','manual_block') WHERE user_id = _user AND status = 'pending';
    UPDATE public.profiles SET archived_at = coalesce(archived_at, now()) WHERE id = _user;
  END IF;
  INSERT INTO public.audit_logs(actor_id, action, target_table, target_id, details)
  VALUES (auth.uid(), 'card_contact_blocked', CASE WHEN _lead IS NOT NULL THEN 'leads' ELSE 'profiles' END, coalesce(_lead, _user)::text, jsonb_build_object('reason', _why, 'numbers', _n));
  RETURN _n;
END $$;

REVOKE ALL ON FUNCTION public.card_can_manage(uuid,uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.add_card_note(uuid,uuid,text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.block_card_contact(uuid,uuid,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.card_can_manage(uuid,uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.add_card_note(uuid,uuid,text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.block_card_contact(uuid,uuid,text) TO authenticated;

INSERT INTO public.deploy_migrations_applied(name) VALUES ('20261229210000_card_note_and_block') ON CONFLICT DO NOTHING;
