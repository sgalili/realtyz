-- The "חסומים" tab in the users archive: everyone on the removal list (their request, or deleted by us)
-- and every broker whose outreach was stopped after a "no", each with a restore action.
ALTER TABLE public.contact_suppressions ADD COLUMN IF NOT EXISTS full_name text;

-- Deleting an account puts its numbers on the removal list, with the name, so nothing we start reaches them again.
CREATE OR REPLACE FUNCTION public.record_deleted_contact(_user uuid, _phones text[], _name text)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE _ph text; _key text; _n int := 0;
BEGIN
  IF auth.role() IS DISTINCT FROM 'service_role' THEN RAISE EXCEPTION 'forbidden' USING ERRCODE='42501'; END IF;
  FOREACH _ph IN ARRAY coalesce(_phones,'{}'::text[]) LOOP
    _key := public.contact_phone_key(_ph);
    CONTINUE WHEN _key IS NULL;
    INSERT INTO public.contact_suppressions(phone_key, phone, user_id, reason, full_name, created_at)
    VALUES(_key, '972'||_key, _user, 'deleted', nullif(btrim(coalesce(_name,'')),''), now())
    ON CONFLICT (phone_key) DO UPDATE SET full_name=coalesce(contact_suppressions.full_name, excluded.full_name),
      reason=CASE WHEN contact_suppressions.lifted_at IS NOT NULL THEN 'deleted' ELSE contact_suppressions.reason END,
      created_at=CASE WHEN contact_suppressions.lifted_at IS NOT NULL THEN now() ELSE contact_suppressions.created_at END,
      lifted_at=NULL, lifted_by=NULL, lift_confirmation=NULL;
    _n := _n + 1;
  END LOOP;
  RETURN _n;
END $$;
REVOKE ALL ON FUNCTION public.record_deleted_contact(uuid,text[],text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.record_deleted_contact(uuid,text[],text) TO service_role;

CREATE OR REPLACE FUNCTION public.super_admin_blocked_contacts()
RETURNS TABLE(item_key text, user_id uuid, full_name text, phone text, reason text, source_text text, created_at timestamptz, account_exists boolean)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
  IF NOT public.has_role(auth.uid(), 'super_admin'::public.app_role) THEN RAISE EXCEPTION 'forbidden' USING ERRCODE='42501'; END IF;
  RETURN QUERY
  SELECT 'k:'||s.phone_key, s.user_id, coalesce(p.full_name, s.full_name), s.phone, s.reason, s.source_text, s.created_at, p.id IS NOT NULL
    FROM public.contact_suppressions s LEFT JOIN public.profiles p ON p.id=s.user_id
   WHERE s.lifted_at IS NULL
  UNION ALL
  SELECT 'u:'||j.broker_id, j.broker_id, p.full_name, coalesce(p.phone, c.whatsapp_phone), 'declined',
         (SELECT e.detail->>'text' FROM public.broker_outreach_events e WHERE e.broker_id=j.broker_id AND e.kind='opt_out' ORDER BY e.created_at DESC LIMIT 1),
         j.opted_out_at, p.id IS NOT NULL
    FROM public.broker_outreach_journeys j
    LEFT JOIN public.profiles p ON p.id=j.broker_id
    LEFT JOIN public.broker_whatsapp_contacts c ON c.broker_id=j.broker_id
   WHERE j.opted_out_at IS NOT NULL
     AND NOT EXISTS(SELECT 1 FROM public.contact_suppressions s WHERE s.user_id=j.broker_id AND s.lifted_at IS NULL)
  ORDER BY 7 DESC;
END $$;
REVOKE ALL ON FUNCTION public.super_admin_blocked_contacts() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.super_admin_blocked_contacts() TO authenticated;

-- Restore one row of the tab: the number leaves the removal list and, for a broker, outreach may start again.
CREATE OR REPLACE FUNCTION public.super_admin_restore_blocked(_item text, _confirmation text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE _u uuid; _key text;
BEGIN
  IF NOT public.has_role(auth.uid(), 'super_admin'::public.app_role) THEN RAISE EXCEPTION 'forbidden' USING ERRCODE='42501'; END IF;
  IF length(btrim(coalesce(_confirmation,''))) < 10 THEN RAISE EXCEPTION 'confirmation_required' USING ERRCODE='22023'; END IF;
  IF _item LIKE 'k:%' THEN
    _key := substr(_item,3);
    SELECT s.user_id INTO _u FROM public.contact_suppressions s WHERE s.phone_key=_key;
    UPDATE public.contact_suppressions SET lifted_at=now(), lifted_by=auth.uid(), lift_confirmation=left(_confirmation,500)
     WHERE (phone_key=_key OR (_u IS NOT NULL AND user_id=_u)) AND lifted_at IS NULL;
  ELSIF _item LIKE 'u:%' THEN
    _u := substr(_item,3)::uuid;
  ELSE RETURN false; END IF;
  IF _u IS NOT NULL THEN
    UPDATE public.broker_outreach_events SET detail = coalesce(detail,'{}'::jsonb) || jsonb_build_object('lifted_at', now(), 'lifted_by', auth.uid())
     WHERE broker_id=_u AND kind='opt_out' AND (detail->>'lifted_at') IS NULL;
    UPDATE public.broker_outreach_journeys SET opted_out_at=NULL, cancel_requested_at=NULL WHERE broker_id=_u;
  END IF;
  INSERT INTO public.audit_logs(actor_id,action,target_table,target_id,details)
  VALUES(auth.uid(),'super_admin.blocked_contact_restored','contact_suppressions',_item,jsonb_build_object('confirmation',left(_confirmation,500)));
  RETURN true;
END $$;
REVOKE ALL ON FUNCTION public.super_admin_restore_blocked(text,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.super_admin_restore_blocked(text,text) TO authenticated;

NOTIFY pgrst, 'reload schema';
INSERT INTO public.deploy_migrations_applied(name) VALUES ('20261220390000_blocked_contacts_tab') ON CONFLICT DO NOTHING;
