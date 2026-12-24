-- The /join landing page (group posts with banner C): from a phone number only, says whether we already
-- created this broker's account (then the existing WhatsApp-code invitation sign in, bound to that broker),
-- whether it is a registered member (plain sign in), or a new broker (sign up). Never returns a name.
CREATE OR REPLACE FUNCTION public.join_phone_status(_phone text)
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE p text := regexp_replace(coalesce(_phone, ''), '\D', '', 'g'); b uuid; n int;
BEGIN
  IF p ~ '^05\d{8}$' THEN p := '972' || substr(p, 2); END IF;
  IF p !~ '^9725\d{8}$' THEN RETURN jsonb_build_object('status', 'invalid'); END IF;
  -- Same binding the invitation sign in checks: one WhatsApp contact row, an imported broker, not a demo account.
  SELECT count(*), min(c.broker_id::text)::uuid INTO n, b FROM public.broker_whatsapp_contacts c
   WHERE c.broker_id = c.workspace_owner_id AND regexp_replace(c.whatsapp_phone, '\D', '', 'g') IN (p, '0' || substr(p, 4));
  IF n = 1 AND EXISTS (SELECT 1 FROM public.admin_broker_onboarding o WHERE o.user_id = b AND (o.import_source IS NOT NULL OR o.invitation_restart_at IS NOT NULL))
     AND NOT EXISTS (SELECT 1 FROM public.demo_view_accounts d WHERE d.user_id = b) THEN
    RETURN jsonb_build_object('status', 'ready', 'broker', b);
  END IF;
  IF EXISTS (SELECT 1 FROM public.profiles pr WHERE regexp_replace(coalesce(pr.phone, ''), '\D', '', 'g') IN (p, '0' || substr(p, 4))) THEN
    RETURN jsonb_build_object('status', 'account');
  END IF;
  RETURN jsonb_build_object('status', 'new');
END $$;
REVOKE ALL ON FUNCTION public.join_phone_status(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.join_phone_status(text) TO anon, authenticated, service_role;

NOTIFY pgrst, 'reload schema';
INSERT INTO public.deploy_migrations_applied(name) VALUES ('20261224600000_join_phone_status') ON CONFLICT DO NOTHING;
