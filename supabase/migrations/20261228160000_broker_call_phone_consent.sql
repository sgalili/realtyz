-- A call approved later than 24 hours after the consent (rescheduled, or the approved retro calls) still has a number:
-- a broker who agreed to a call (call_consent_at) and has exactly one WhatsApp number of his own, used by nobody else.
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
      WHERE j.broker_id=_broker AND j.stage IN ('invited_demo','link_nudge') AND j.enabled AND j.opted_out_at IS NULL AND j.cancel_requested_at IS NULL AND j.call_consent_at IS NOT NULL
        AND (SELECT count(*) FROM public.broker_whatsapp_contacts x WHERE x.broker_id=_broker AND x.workspace_owner_id=_broker)=1
        AND (SELECT count(*) FROM public.broker_whatsapp_contacts x WHERE x.whatsapp_phone=c.whatsapp_phone)=1
      LIMIT 1));
$function$;

INSERT INTO public.deploy_migrations_applied(name) VALUES ('20261228160000_broker_call_phone_consent') ON CONFLICT DO NOTHING;
