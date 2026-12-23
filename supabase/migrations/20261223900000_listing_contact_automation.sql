-- A property's contact button carries Rita's handling chosen by the owner (contact_options.automation):
-- a client who first comes through that button gets that mode, that name and that WhatsApp account.
CREATE OR REPLACE FUNCTION public.apply_listing_contact_automation(_owner uuid, _lead uuid, _listing uuid, _button text)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $function$
DECLARE
  cfg jsonb;
  m text;
  who text;
  acct text;
BEGIN
  IF _button NOT IN ('digital', 'whatsapp', 'phone') THEN RETURN false; END IF;
  SELECT l.contact_options -> 'automation' -> _button INTO cfg
  FROM listings l WHERE l.id = _listing AND l.workspace_owner_id = _owner;
  IF cfg IS NULL OR jsonb_typeof(cfg) <> 'object' THEN RETURN false; END IF;
  m := cfg ->> 'mode';
  who := cfg ->> 'identity';
  acct := cfg ->> 'account';
  IF m IN ('off', 'semi', 'autopilot') THEN
    UPDATE leads SET rita_mode = m, ai_autopilot = (m = 'autopilot') WHERE id = _lead AND workspace_owner_id = _owner;
  END IF;
  IF who IN ('self', 'rita') OR acct IN ('self', 'rita') THEN
    INSERT INTO platform_settings (user_id, extra) VALUES (_owner, '{}'::jsonb) ON CONFLICT (user_id) DO NOTHING;
    UPDATE platform_settings ps SET extra = COALESCE(ps.extra, '{}'::jsonb)
      || CASE WHEN who IN ('self', 'rita') THEN jsonb_build_object('rita_identities', COALESCE(ps.extra -> 'rita_identities', '{}'::jsonb) || jsonb_build_object('lead:' || _lead, who)) ELSE '{}'::jsonb END
      || CASE WHEN acct IN ('self', 'rita') THEN jsonb_build_object('wa_accounts', COALESCE(ps.extra -> 'wa_accounts', '{}'::jsonb) || jsonb_build_object('lead:' || _lead, acct)) ELSE '{}'::jsonb END
    WHERE ps.user_id = _owner;
  END IF;
  RETURN true;
END;
$function$;
REVOKE ALL ON FUNCTION public.apply_listing_contact_automation(uuid, uuid, uuid, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.apply_listing_contact_automation(uuid, uuid, uuid, text) TO service_role;
NOTIFY pgrst, 'reload schema';
INSERT INTO public.deploy_migrations_applied(name) VALUES ('20261223900000_listing_contact_automation') ON CONFLICT DO NOTHING;
