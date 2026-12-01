DROP POLICY IF EXISTS account_lead_limits_scope ON public.account_lead_limits;
CREATE POLICY account_lead_limits_select ON public.account_lead_limits FOR SELECT TO authenticated
  USING (public.can_access_workspace_owner(user_id));
CREATE POLICY account_lead_limits_insert ON public.account_lead_limits FOR INSERT TO authenticated
  WITH CHECK (user_id = (select auth.uid()) OR (select public.has_role((select auth.uid()), 'super_admin')));
CREATE POLICY account_lead_limits_update ON public.account_lead_limits FOR UPDATE TO authenticated
  USING (user_id = (select auth.uid()) OR (select public.has_role((select auth.uid()), 'super_admin')))
  WITH CHECK (user_id = (select auth.uid()) OR (select public.has_role((select auth.uid()), 'super_admin')));
CREATE POLICY account_lead_limits_delete ON public.account_lead_limits FOR DELETE TO authenticated
  USING (user_id = (select auth.uid()) OR (select public.has_role((select auth.uid()), 'super_admin')));

CREATE OR REPLACE FUNCTION public.cancel_future_listing_posts(_listing_id uuid)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE n integer; _role text := auth.role(); _ok boolean;
BEGIN
  IF _role = 'anon' THEN RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501'; END IF;
  IF _role = 'authenticated' THEN
    SELECT (l.owner_id = auth.uid() OR l.user_id = auth.uid()
            OR public.can_access_workspace_owner(l.workspace_owner_id)
            OR public.has_role(auth.uid(), 'super_admin'))
      INTO _ok FROM public.listings l WHERE l.id = _listing_id;
    IF NOT COALESCE(_ok, false) THEN RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501'; END IF;
  END IF;
  DELETE FROM public.campaign_logs
   WHERE listing_id = _listing_id
     AND status = 'scheduled'
     AND (sent_at IS NULL OR sent_at > now());
  GET DIAGNOSTICS n = ROW_COUNT;
  RETURN COALESCE(n, 0);
END;
$function$;
REVOKE EXECUTE ON FUNCTION public.cancel_future_listing_posts(uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.cancel_future_listing_posts(uuid) TO authenticated, service_role;