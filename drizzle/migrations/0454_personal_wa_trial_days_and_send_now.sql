ALTER TABLE public.platform_system_settings ADD COLUMN IF NOT EXISTS personal_wa_trial_days integer NOT NULL DEFAULT 7 CHECK (personal_wa_trial_days BETWEEN 1 AND 90);
ALTER TABLE public.personal_whatsapp_trials ALTER COLUMN expires_at SET DEFAULT (now() + interval '7 days');

CREATE OR REPLACE FUNCTION public.personal_wa_trial_interval() RETURNS interval LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT make_interval(days => coalesce((SELECT personal_wa_trial_days FROM public.platform_system_settings WHERE id = true), 7))
$$;

CREATE OR REPLACE FUNCTION public.activate_personal_wa_trial_on_connection()
 RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$ BEGIN
IF NEW.qr_status='connected' AND NEW.connection_type='qr_session' AND NEW.green_api_instance_id IS NOT NULL AND NEW.qr_phone IS NOT NULL THEN
UPDATE public.personal_whatsapp_trials SET activated_at=now(),expires_at=now()+public.personal_wa_trial_interval(),next_cleanup_at=now() WHERE user_id=NEW.workspace_owner_id AND workspace_owner_id=NEW.workspace_owner_id AND phone=NEW.qr_phone AND instance_id=NEW.green_api_instance_id AND status='active' AND activated_at IS NULL;
END IF; RETURN NEW; END $function$;

DROP FUNCTION IF EXISTS public.get_public_platform_settings();
CREATE FUNCTION public.get_public_platform_settings()
 RETURNS TABLE(platform_mode text, monthly_free_credits numeric, personal_wa_trial_days integer)
 LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
  SELECT s.platform_mode::text, s.monthly_free_credits::numeric, s.personal_wa_trial_days FROM public.platform_system_settings s WHERE s.id = true
$function$;
GRANT EXECUTE ON FUNCTION public.get_public_platform_settings() TO anon, authenticated;

CREATE OR REPLACE FUNCTION public.start_personal_wa_batch_now(_owner uuid, _instance text, _batch uuid)
 RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$ DECLARE n integer; BEGIN
IF auth.role() IS DISTINCT FROM 'service_role' THEN RAISE EXCEPTION 'forbidden'; END IF;
UPDATE public.campaign_activity_queue SET scheduled_for = now()
 WHERE workspace_owner_id=_owner AND wa_instance_id=_instance AND payload->>'wa_batch'=_batch::text AND status='pending';
GET DIAGNOSTICS n = ROW_COUNT;
UPDATE public.personal_whatsapp_campaign_limits SET next_send_at = least(next_send_at, now()) WHERE instance_id=_instance AND workspace_owner_id=_owner AND NOT paused;
RETURN n; END $function$;
REVOKE ALL ON FUNCTION public.start_personal_wa_batch_now(uuid, text, uuid) FROM PUBLIC, anon, authenticated;