CREATE TABLE public.personal_whatsapp_message_log (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_owner_id uuid NOT NULL,
  instance_id text NOT NULL,
  event_type text NOT NULL,
  direction text NOT NULL CHECK (direction IN ('in','out','status')),
  external_id text NOT NULL,
  chat_id text,
  sender text,
  body text,
  delivery_status text NOT NULL DEFAULT '',
  provider_timestamp timestamptz,
  payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (instance_id, direction, external_id, delivery_status)
);
CREATE INDEX personal_whatsapp_message_log_owner_idx ON public.personal_whatsapp_message_log (workspace_owner_id, created_at DESC);
GRANT SELECT ON public.personal_whatsapp_message_log TO authenticated;
GRANT ALL ON public.personal_whatsapp_message_log TO service_role;
ALTER TABLE public.personal_whatsapp_message_log ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Workspace members read personal WhatsApp log" ON public.personal_whatsapp_message_log
  FOR SELECT TO authenticated USING (public.can_access_workspace_owner(workspace_owner_id));