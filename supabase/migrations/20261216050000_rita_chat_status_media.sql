-- Rita chats look like WhatsApp: delivery ticks for outgoing messages and real attachments.
ALTER TABLE public.rita_live_messages ADD COLUMN IF NOT EXISTS delivery_status text;
ALTER TABLE public.rita_live_messages ADD COLUMN IF NOT EXISTS media jsonb;

-- Private files of Rita chats (received and sent); only server functions read and write them.
INSERT INTO storage.buckets (id, name, public)
VALUES ('rita-chat-media', 'rita-chat-media', false)
ON CONFLICT (id) DO NOTHING;
