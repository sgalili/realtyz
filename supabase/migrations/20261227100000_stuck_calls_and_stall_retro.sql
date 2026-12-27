-- 1. Reminder calls (link_nudge) never dialed: the phone lookup only knew the invited_demo stage.
--    Now a link_nudge call uses the broker's own single WhatsApp number (the one he answered from).
CREATE OR REPLACE FUNCTION public.invited_broker_call_phone(_broker uuid)
RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $function$
  SELECT COALESCE(
    (SELECT e.detail->>'phone' FROM public.broker_outreach_events e
      JOIN public.broker_outreach_journeys j ON j.broker_id=e.broker_id AND j.stage='invited_demo' AND j.enabled AND j.opted_out_at IS NULL AND j.cancel_requested_at IS NULL AND j.call_consent_at IS NOT NULL
      JOIN public.broker_whatsapp_contacts c ON c.broker_id=j.broker_id AND c.workspace_owner_id=j.broker_id AND c.whatsapp_phone=e.detail->>'phone'
      WHERE e.broker_id=_broker AND e.kind='invited_demo_consent' AND e.created_at>clock_timestamp()-interval '24 hours'
        AND (SELECT count(*) FROM public.broker_whatsapp_contacts WHERE whatsapp_phone=c.whatsapp_phone)=1
      ORDER BY e.created_at DESC LIMIT 1),
    (SELECT c.whatsapp_phone FROM public.broker_outreach_journeys j
      JOIN public.broker_whatsapp_contacts c ON c.broker_id=j.broker_id AND c.workspace_owner_id=j.broker_id
      WHERE j.broker_id=_broker AND j.stage='link_nudge' AND j.enabled AND j.opted_out_at IS NULL AND j.cancel_requested_at IS NULL AND j.call_consent_at IS NOT NULL
        AND (SELECT count(*) FROM public.broker_whatsapp_contacts x WHERE x.broker_id=_broker AND x.workspace_owner_id=_broker)=1
        AND (SELECT count(*) FROM public.broker_whatsapp_contacts x WHERE x.whatsapp_phone=c.whatsapp_phone)=1
      LIMIT 1));
$function$;

-- 2. A due call that cannot be dialed is marked blocked with the reason, instead of staying pending forever
--    and holding up the five-at-a-time queue for everyone behind it.
CREATE OR REPLACE FUNCTION public.claim_rita_broker_demo(_broker uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $function$
DECLARE j public.broker_outreach_journeys; call_phone text;
BEGIN
 IF auth.role() IS DISTINCT FROM 'service_role' THEN RAISE EXCEPTION 'forbidden' USING ERRCODE='42501'; END IF;
 SELECT * INTO j FROM public.broker_outreach_journeys WHERE broker_id=_broker FOR UPDATE;
 IF NOT FOUND THEN RETURN NULL; END IF;
 IF j.stage='link_nudge' AND j.call_status='pending' AND (j.first_otp_login_at IS NOT NULL OR EXISTS(SELECT 1 FROM public.admin_broker_onboarding WHERE user_id=_broker AND first_login_at IS NOT NULL)) THEN
   UPDATE public.broker_outreach_journeys SET call_status='cancelled', last_error=NULL WHERE broker_id=_broker; RETURN NULL;
 END IF;
 IF j.call_status <> 'pending' OR j.call_provider IS DISTINCT FROM 'elevenlabs' OR j.call_provider_id IS NOT NULL OR j.call_due_at IS NULL OR j.call_due_at > clock_timestamp() THEN RETURN NULL; END IF;
 call_phone:=CASE WHEN j.stage IN ('invited_demo','link_nudge') THEN public.invited_broker_call_phone(_broker) ELSE j.otp_verified_phone END;
 IF NOT j.enabled OR j.opted_out_at IS NOT NULL OR j.cancel_requested_at IS NOT NULL THEN
   UPDATE public.broker_outreach_journeys SET call_status='cancelled', last_error='בוטל: הוסר או ביקש לעצור' WHERE broker_id=_broker; RETURN NULL;
 END IF;
 IF j.call_consent_at IS NULL OR j.interested_at IS NULL OR call_phone IS NULL THEN
   UPDATE public.broker_outreach_journeys SET call_status='blocked', last_error=CASE WHEN call_phone IS NULL THEN 'אין מספר טלפון מאומת לשיחה' ELSE 'אין הסכמה לשיחה' END WHERE broker_id=_broker; RETURN NULL;
 END IF;
 IF j.call_due_at < clock_timestamp()-interval '90 seconds' THEN UPDATE public.broker_outreach_journeys SET call_status='blocked',last_error='חלון השיחה חלף; נדרש אישור חדש' WHERE broker_id=_broker; RETURN NULL; END IF;
 UPDATE public.broker_outreach_journeys SET call_status='scheduling' WHERE broker_id=_broker;
 RETURN to_jsonb(j)||jsonb_build_object('call_phone',call_phone);
END $function$;

-- 3. The approved one-time follow-up for 24 stalled conversations (Sunday 27/12 from 10:00 Israel),
--    and a call two hours later for those who agreed to a call and did not answer the follow-up.
CREATE TABLE IF NOT EXISTS public.rita_stall_retro (
  user_id uuid PRIMARY KEY,
  send_message boolean NOT NULL DEFAULT true,
  send_after timestamptz NOT NULL,
  call_after timestamptz,
  status text NOT NULL DEFAULT 'queued',
  sent_at timestamptz,
  message_id text,
  call_armed_at timestamptz,
  error text,
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.rita_stall_retro ENABLE ROW LEVEL SECURITY;

INSERT INTO public.rita_stall_retro(user_id, send_after, call_after)
SELECT u.id, '2026-12-27 08:00:00+00',
  CASE WHEN EXISTS (SELECT 1 FROM public.broker_outreach_journeys j WHERE j.broker_id=u.id AND j.call_consent_at IS NOT NULL AND j.opted_out_at IS NULL)
       THEN timestamptz '2026-12-27 10:00:00+00' END
FROM unnest(ARRAY[
  '21fe6d39-fd34-475c-886e-5fba9678dd01','21b32d5d-afcd-4a4e-b85e-70f6810ba730','19f55543-eb45-4d68-b2e3-6f2ef9e3e94f',
  'eebd9192-4de1-4f2d-bd68-e1f605585e6f','dcaf7171-3495-48d0-99f3-a2f4fedcb96d','06d132c1-edd4-4f58-bb8a-67e434cbec4b',
  'b9ddb3e4-7b67-48dd-b14a-18febf0727d4','0384dece-84da-4feb-a95f-236b58a9ae61','476f8cdf-6db3-4671-b702-d1304a48b7ef',
  '26a2fd88-932f-4b2a-9386-a0435338e9ea','23786705-7c89-413c-9bf2-12187c234b1e','251eb08f-1625-481d-a76a-23b525da9dbf',
  '246cfdea-b58a-427d-acf3-9f6703000521','21d25c4b-e9f3-4f44-9f2f-38a4408db23e','1ed07296-01b2-4085-966b-1286e2e14297',
  '1a8d36d3-4a48-4c3b-8a16-fa1508ebcfc6','197c35b6-eece-45fa-9b9c-427343291c6b','14146e15-fc76-4ff9-bcd1-a4cfe49041f3',
  '18ca8482-189b-4345-ad58-980b3452e9ff','0f5f3d73-04ee-4890-82f6-59f7f913eda8','0f53eee6-0d5b-4215-a2d8-eb114363e35b',
  '07721bec-2723-456e-91f3-032b7eacf3ff','054e234b-54fb-4c03-b45c-49e188e4a7a5','009638c5-d170-4c77-a810-7f5b25349e18'
]::uuid[]) AS u(id)
ON CONFLICT (user_id) DO NOTHING;

-- Eduardo tapped "איך אני נשמעת?" and got no answer: only the call he asked for, Sunday 10:00 Israel.
INSERT INTO public.rita_stall_retro(user_id, send_message, send_after, call_after, status)
VALUES ('26d5305e-3e45-4a68-bd8f-3ddb334e79b0', false, '2026-12-27 08:00:00+00', '2026-12-27 08:00:00+00', 'call_only')
ON CONFLICT (user_id) DO NOTHING;

INSERT INTO public.deploy_migrations_applied(name) VALUES ('20261227100000_stuck_calls_and_stall_retro') ON CONFLICT DO NOTHING;
