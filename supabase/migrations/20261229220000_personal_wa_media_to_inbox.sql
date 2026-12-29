-- Personal WhatsApp files: a photo, video, voice note or document reaches the client chat too, even without text.
-- The webhook and the sync copy the file to the private personal-wa-media bucket and put {path,mime,kind,name}
-- in the log payload; the chat row carries it in metadata (media_path, message_type) and the app signs it per message.
CREATE OR REPLACE FUNCTION public.personal_wa_log_to_inbox()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE
  _phone text := split_part(coalesce(NEW.chat_id,''),'@',1);
  _media jsonb := CASE WHEN NEW.payload->'media' ? 'path' THEN NEW.payload->'media' ELSE NULL END;
  _extra jsonb := '{}'::jsonb;
BEGIN
  IF NEW.lead_id IS NULL OR coalesce(NEW.external_id,'') = '' OR NEW.chat_id NOT LIKE '%@c.us' THEN RETURN NEW; END IF;
  IF btrim(coalesce(NEW.body,'')) = '' AND _media IS NULL THEN RETURN NEW; END IF;
  -- Messages sent from the app are already in the chat; only incoming ones and those typed on the phone are added.
  IF NOT (NEW.direction = 'in' OR (NEW.direction = 'out' AND NEW.event_type IN ('outgoingMessageReceived','history_import'))) THEN RETURN NEW; END IF;
  IF _media IS NOT NULL THEN
    _extra := jsonb_build_object('message_type', _media->>'kind', 'media_path', _media->>'path', 'media_mime', _media->>'mime', 'file_name', _media->>'name', 'media_bucket', 'personal-wa-media');
  END IF;
  IF EXISTS (SELECT 1 FROM public.messages m WHERE m.lead_id = NEW.lead_id AND m.metadata->>'message_id' = NEW.external_id) THEN
    -- A captioned photo already in the chat gets its file once it is stored.
    IF _media IS NOT NULL THEN
      UPDATE public.messages SET metadata = metadata || _extra
       WHERE lead_id = NEW.lead_id AND metadata->>'message_id' = NEW.external_id AND NOT (metadata ? 'media_path');
    END IF;
    RETURN NEW;
  END IF;
  INSERT INTO public.messages(lead_id, direction, sender_type, content, channel, platform, created_at, metadata)
  VALUES (NEW.lead_id,
          CASE WHEN NEW.direction = 'in' THEN 'inbound' ELSE 'outbound' END,
          CASE WHEN NEW.direction = 'in' THEN 'voter' ELSE 'agent' END,
          coalesce(NEW.body, ''), 'whatsapp', 'whatsapp', coalesce(NEW.provider_timestamp, NEW.created_at),
          jsonb_build_object('message_id', NEW.external_id, 'external_id', NEW.external_id, 'provider', 'GREEN_API',
                             'source', 'personal_whatsapp', 'sender_phone', _phone, 'instance_id', NEW.instance_id) || _extra);
  RETURN NEW;
EXCEPTION WHEN OTHERS THEN
  RETURN NEW; -- The log row always stays, even if the chat copy fails.
END $$;

DROP TRIGGER IF EXISTS personal_wa_log_to_inbox ON public.personal_whatsapp_message_log;
CREATE TRIGGER personal_wa_log_to_inbox AFTER INSERT OR UPDATE OF lead_id, payload ON public.personal_whatsapp_message_log
  FOR EACH ROW EXECUTE FUNCTION public.personal_wa_log_to_inbox();

INSERT INTO public.deploy_migrations_applied(name) VALUES ('20261229220000_personal_wa_media_to_inbox') ON CONFLICT DO NOTHING;
