REVOKE EXECUTE ON FUNCTION public.acquire_scheduler_lock(text, integer, text) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.release_scheduler_lock(text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.acquire_scheduler_lock(text, integer, text) TO service_role;
GRANT EXECUTE ON FUNCTION public.release_scheduler_lock(text, text) TO service_role;

ALTER POLICY "Users view own upgrade leads" ON public.admin_leads
  USING ((auth.uid() = user_id) OR public.has_role(auth.uid(), 'super_admin'::public.app_role));

ALTER POLICY "brokers update workspace referrals" ON public.affiliate_referrals
  USING (public.can_access_workspace_owner(broker_id) AND affiliate_id <> auth.uid())
  WITH CHECK (public.can_access_workspace_owner(broker_id) AND affiliate_id <> auth.uid());

CREATE OR REPLACE FUNCTION public.guard_homely_admin_disable()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $fn$
BEGIN
  IF OLD.connection_status = 'disabled_by_admin'
     AND NEW.connection_status IS DISTINCT FROM OLD.connection_status
     AND auth.uid() IS NOT NULL
     AND NOT public.has_role(auth.uid(), 'super_admin'::public.app_role) THEN
    RAISE EXCEPTION 'homely_disabled_by_admin' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END
$fn$;

REVOKE EXECUTE ON FUNCTION public.guard_homely_admin_disable() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_guard_homely_admin_disable ON public.homely_broker_credentials;
CREATE TRIGGER trg_guard_homely_admin_disable
  BEFORE UPDATE ON public.homely_broker_credentials
  FOR EACH ROW EXECUTE FUNCTION public.guard_homely_admin_disable();