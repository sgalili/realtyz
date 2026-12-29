-- Personal WhatsApp: a client's incoming message (and one the broker typed on the phone) shows in the client chat.
-- Every path that logs a message (webhook, 5 minute sync, manual scan) goes through this one trigger.
CREATE OR REPLACE FUNCTION public.personal_wa_log_to_inbox()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE _phone text := split_part(coalesce(NEW.chat_id,''),'@',1);
BEGIN
  IF NEW.lead_id IS NULL OR coalesce(NEW.external_id,'') = '' OR btrim(coalesce(NEW.body,'')) = ''
     OR NEW.chat_id NOT LIKE '%@c.us' THEN RETURN NEW; END IF;
  -- Messages sent from the app are already in the chat; only incoming ones and those typed on the phone are added.
  IF NOT (NEW.direction = 'in' OR (NEW.direction = 'out' AND NEW.event_type IN ('outgoingMessageReceived','history_import'))) THEN RETURN NEW; END IF;
  IF EXISTS (SELECT 1 FROM public.messages m WHERE m.lead_id = NEW.lead_id AND m.metadata->>'message_id' = NEW.external_id) THEN RETURN NEW; END IF;
  INSERT INTO public.messages(lead_id, direction, sender_type, content, channel, platform, created_at, metadata)
  VALUES (NEW.lead_id,
          CASE WHEN NEW.direction = 'in' THEN 'inbound' ELSE 'outbound' END,
          CASE WHEN NEW.direction = 'in' THEN 'voter' ELSE 'agent' END,
          NEW.body, 'whatsapp', 'whatsapp', coalesce(NEW.provider_timestamp, NEW.created_at),
          jsonb_build_object('message_id', NEW.external_id, 'external_id', NEW.external_id, 'provider', 'GREEN_API',
                             'source', 'personal_whatsapp', 'sender_phone', _phone, 'instance_id', NEW.instance_id));
  RETURN NEW;
EXCEPTION WHEN OTHERS THEN
  RETURN NEW; -- The log row always stays, even if the chat copy fails.
END $$;

DROP TRIGGER IF EXISTS personal_wa_log_to_inbox ON public.personal_whatsapp_message_log;
CREATE TRIGGER personal_wa_log_to_inbox AFTER INSERT OR UPDATE OF lead_id ON public.personal_whatsapp_message_log
  FOR EACH ROW EXECUTE FUNCTION public.personal_wa_log_to_inbox();

-- The last 30 days, once.
INSERT INTO public.messages(lead_id, direction, sender_type, content, channel, platform, created_at, metadata)
SELECT DISTINCT ON (l.lead_id, l.external_id) l.lead_id,
       CASE WHEN l.direction = 'in' THEN 'inbound' ELSE 'outbound' END,
       CASE WHEN l.direction = 'in' THEN 'voter' ELSE 'agent' END,
       l.body, 'whatsapp', 'whatsapp', coalesce(l.provider_timestamp, l.created_at),
       jsonb_build_object('message_id', l.external_id, 'external_id', l.external_id, 'provider', 'GREEN_API',
                          'source', 'personal_whatsapp', 'sender_phone', split_part(l.chat_id,'@',1), 'instance_id', l.instance_id)
  FROM public.personal_whatsapp_message_log l
 WHERE l.lead_id IS NOT NULL AND coalesce(l.external_id,'') <> '' AND btrim(coalesce(l.body,'')) <> ''
   AND l.chat_id LIKE '%@c.us' AND l.created_at > now() - interval '30 days'
   AND (l.direction = 'in' OR (l.direction = 'out' AND l.event_type IN ('outgoingMessageReceived','history_import')))
   AND NOT EXISTS (SELECT 1 FROM public.messages m WHERE m.lead_id = l.lead_id AND m.metadata->>'message_id' = l.external_id)
 ORDER BY l.lead_id, l.external_id, l.created_at;

INSERT INTO public.deploy_migrations_applied(name) VALUES ('20261229200000_personal_wa_inbound_to_inbox') ON CONFLICT DO NOTHING;
