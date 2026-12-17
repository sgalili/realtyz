-- Rita's default everywhere, for every existing and future user: semi automatic (Rita drafts, the user approves),
-- signed in the user's own name when their personal WhatsApp is connected, otherwise in Rita's name from the official number.
ALTER TABLE public.platform_settings ADD COLUMN IF NOT EXISTS rita_mode text;
ALTER TABLE public.platform_settings ALTER COLUMN rita_mode SET DEFAULT 'semi';
ALTER TABLE public.platform_settings ALTER COLUMN enable_ai_autopilot SET DEFAULT false;

CREATE OR REPLACE FUNCTION public.rita_personal_connected(_owner uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM public.workspace_whatsapp_settings w WHERE w.workspace_owner_id = _owner AND w.qr_status = 'connected');
$$;
REVOKE ALL ON FUNCTION public.rita_personal_connected(uuid) FROM PUBLIC, anon, authenticated;

-- Existing workspaces: semi, no per client kind overrides, and the name follows the personal connection.
UPDATE public.platform_settings ps
SET rita_mode = 'semi',
    enable_ai_autopilot = false,
    extra = (COALESCE(ps.extra, '{}'::jsonb) - 'rita_client_kind_modes')
      || jsonb_build_object('rita_identities', COALESCE(ps.extra -> 'rita_identities', '{}'::jsonb)
        || jsonb_build_object('workspace', CASE WHEN public.rita_personal_connected(ps.user_id) THEN 'self' ELSE 'rita' END)),
    updated_at = now();

-- Users without a settings row get one with the same default.
INSERT INTO public.platform_settings (user_id, rita_mode, enable_ai_autopilot, extra)
SELECT p.id, 'semi', false, jsonb_build_object('rita_identities', jsonb_build_object('workspace', CASE WHEN public.rita_personal_connected(p.id) THEN 'self' ELSE 'rita' END))
FROM public.profiles p
WHERE NOT EXISTS (SELECT 1 FROM public.platform_settings s WHERE s.user_id = p.id)
ON CONFLICT (user_id) DO NOTHING;

-- From now on: connecting the personal WhatsApp switches the default to "in my name"; disconnecting returns it to Rita.
CREATE OR REPLACE FUNCTION public.rita_identity_follows_personal_wa()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE who text;
BEGIN
  IF NEW.workspace_owner_id IS NULL THEN RETURN NEW; END IF;
  IF TG_OP = 'UPDATE' AND NEW.qr_status IS NOT DISTINCT FROM OLD.qr_status THEN RETURN NEW; END IF;
  IF NEW.qr_status = 'connected' THEN who := 'self';
  ELSIF NEW.qr_status IN ('disconnected', 'error') THEN who := 'rita';
  ELSE RETURN NEW; END IF;
  INSERT INTO public.platform_settings (user_id, rita_mode, enable_ai_autopilot, extra)
  VALUES (NEW.workspace_owner_id, 'semi', false, jsonb_build_object('rita_identities', jsonb_build_object('workspace', who)))
  ON CONFLICT (user_id) DO UPDATE
    SET extra = COALESCE(public.platform_settings.extra, '{}'::jsonb)
      || jsonb_build_object('rita_identities', COALESCE(public.platform_settings.extra -> 'rita_identities', '{}'::jsonb) || jsonb_build_object('workspace', who)),
        updated_at = now();
  RETURN NEW;
EXCEPTION WHEN others THEN
  RAISE WARNING 'rita_identity_follows_personal_wa: %', SQLERRM;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS rita_identity_follows_personal_wa ON public.workspace_whatsapp_settings;
CREATE TRIGGER rita_identity_follows_personal_wa AFTER INSERT OR UPDATE OF qr_status ON public.workspace_whatsapp_settings
  FOR EACH ROW EXECUTE FUNCTION public.rita_identity_follows_personal_wa();

-- New users start on the same default.
CREATE OR REPLACE FUNCTION public.rita_default_for_new_profile()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  INSERT INTO public.platform_settings (user_id, rita_mode, enable_ai_autopilot, extra)
  VALUES (NEW.id, 'semi', false, jsonb_build_object('rita_identities', jsonb_build_object('workspace', 'rita')))
  ON CONFLICT (user_id) DO NOTHING;
  RETURN NEW;
EXCEPTION WHEN others THEN
  RAISE WARNING 'rita_default_for_new_profile: %', SQLERRM;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS rita_default_for_new_profile ON public.profiles;
CREATE TRIGGER rita_default_for_new_profile AFTER INSERT ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.rita_default_for_new_profile();

INSERT INTO public.deploy_migrations_applied(name) VALUES ('20261218150000_rita_default_semi_self') ON CONFLICT DO NOTHING;
