-- Super Admin: what each user already set up among the tools, so Rita's nudge offers the next one.
CREATE OR REPLACE FUNCTION public.super_admin_users_tools(_ids uuid[])
RETURNS TABLE(user_id uuid, docs integer, campaigns integer, monitors integer, personal_wa boolean)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT public.has_role(auth.uid(), 'super_admin'::app_role) THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
  END IF;
  RETURN QUERY
  SELECT u.id,
    (SELECT count(*)::int FROM public.closing_documents d WHERE COALESCE(d.workspace_owner_id, d.user_id) = u.id),
    (SELECT count(*)::int FROM public.campaign_logs c WHERE COALESCE(c.workspace_owner_id, c.user_id) = u.id),
    (SELECT count(*)::int FROM public.wa_group_monitor_rules w WHERE w.workspace_owner_id = u.id)
      + (SELECT count(*)::int FROM public.fb_monitor_rules f WHERE f.workspace_owner_id = u.id),
    EXISTS (SELECT 1 FROM public.workspace_whatsapp_settings s WHERE s.workspace_owner_id = u.id AND s.qr_status = 'connected')
  FROM unnest(_ids) AS u(id);
END;
$$;
REVOKE ALL ON FUNCTION public.super_admin_users_tools(uuid[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.super_admin_users_tools(uuid[]) TO authenticated;

INSERT INTO public.deploy_migrations_applied(name) VALUES ('20261218170000_super_admin_users_tools') ON CONFLICT DO NOTHING;
