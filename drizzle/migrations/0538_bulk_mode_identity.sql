-- The bulk automatic reply change saves "בשמי" or "בשם ריטה" on the server with every batch, so a stopped run never leaves
-- cards on the wrong identity. Same work as the three argument version, plus the identity on the given settings owner.
CREATE OR REPLACE FUNCTION public.admin_bulk_lead_mode(_phones text[], _names text[], _mode text, _identity text, _settings_owner uuid)
RETURNS TABLE(lead_id uuid)
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE me uuid := auth.uid(); ids uuid[]; owner uuid := coalesce(_settings_owner, auth.uid());
BEGIN
  IF NOT public.has_role(me,'super_admin') THEN RAISE EXCEPTION 'not allowed'; END IF;
  SELECT array_agg(b.lead_id) INTO ids FROM public.admin_bulk_lead_mode(_phones, _names, _mode) b;
  IF _mode <> 'off' AND _identity IN ('self','rita') AND coalesce(array_length(ids,1),0) > 0 THEN
    INSERT INTO public.platform_settings(user_id, extra)
    VALUES (owner, jsonb_build_object('rita_identities', (SELECT jsonb_object_agg('lead:'||i, _identity) FROM unnest(ids) i)))
    ON CONFLICT (user_id) DO UPDATE SET extra = coalesce(public.platform_settings.extra,'{}'::jsonb)
      || jsonb_build_object('rita_identities',
           coalesce(public.platform_settings.extra->'rita_identities','{}'::jsonb)
           || (SELECT jsonb_object_agg('lead:'||i, _identity) FROM unnest(ids) i));
  END IF;
  RETURN QUERY SELECT unnest(coalesce(ids, '{}'::uuid[]));
END $$;
REVOKE ALL ON FUNCTION public.admin_bulk_lead_mode(text[], text[], text, text, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_bulk_lead_mode(text[], text[], text, text, uuid) TO authenticated;
INSERT INTO public.deploy_migrations_applied(name) VALUES ('20261219070000_bulk_mode_identity') ON CONFLICT DO NOTHING;
