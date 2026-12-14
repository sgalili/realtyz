-- Follow-up after a personal WhatsApp campaign: the mode chosen for each sent batch,
-- and one row per reply that arrived to a chat that received that batch.

CREATE TABLE IF NOT EXISTS public.personal_wa_campaign_followups (
  batch text PRIMARY KEY,
  workspace_owner_id uuid NOT NULL,
  instance_id text NOT NULL,
  mode text NOT NULL CHECK (mode IN ('off', 'semi', 'autopilot')),
  identity text NOT NULL CHECK (identity IN ('self', 'rita')),
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.personal_wa_campaign_followups ENABLE ROW LEVEL SECURITY;
CREATE POLICY personal_wa_campaign_followups_read ON public.personal_wa_campaign_followups
  FOR SELECT TO authenticated USING (public.ws_current_access(workspace_owner_id));

CREATE TABLE IF NOT EXISTS public.personal_wa_campaign_replies (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_owner_id uuid NOT NULL,
  instance_id text NOT NULL,
  chat_id text NOT NULL,
  batch text NOT NULL,
  incoming_external_id text NOT NULL,
  incoming_text text NOT NULL,
  mode text NOT NULL CHECK (mode IN ('semi', 'autopilot')),
  identity text NOT NULL CHECK (identity IN ('self', 'rita')),
  reply text,
  status text NOT NULL DEFAULT 'received' CHECK (status IN ('received', 'draft', 'sending', 'sent', 'uncertain', 'dismissed', 'closed', 'failed')),
  provider_id text,
  last_error text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (instance_id, incoming_external_id)
);
CREATE INDEX IF NOT EXISTS personal_wa_campaign_replies_chat_idx
  ON public.personal_wa_campaign_replies (workspace_owner_id, instance_id, chat_id, created_at DESC);
ALTER TABLE public.personal_wa_campaign_replies ENABLE ROW LEVEL SECURITY;
CREATE POLICY personal_wa_campaign_replies_read ON public.personal_wa_campaign_replies
  FOR SELECT TO authenticated USING (public.ws_current_access(workspace_owner_id));
