CREATE TABLE public.personal_whatsapp_inbound_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  instance_id text NOT NULL,
  external_id text NOT NULL,
  workspace_owner_id uuid NOT NULL,
  conversation_id uuid NOT NULL REFERENCES public.wa_monitor_conversations(id) ON DELETE CASCADE,
  payload jsonb NOT NULL,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','processed','ignored')),
  attempts integer NOT NULL DEFAULT 0,
  processed_at timestamptz,
  processing_error text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(instance_id, external_id)
);
GRANT SELECT ON public.personal_whatsapp_inbound_events TO authenticated;
GRANT ALL ON public.personal_whatsapp_inbound_events TO service_role;
ALTER TABLE public.personal_whatsapp_inbound_events ENABLE ROW LEVEL SECURITY;
CREATE POLICY personal_whatsapp_inbound_events_workspace_read ON public.personal_whatsapp_inbound_events FOR SELECT TO authenticated USING (public.ws_current_access(workspace_owner_id));
CREATE INDEX personal_whatsapp_inbound_events_pending_idx ON public.personal_whatsapp_inbound_events(status, created_at) WHERE status = 'pending';