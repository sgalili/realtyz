CREATE TABLE public.lead_whatsapp_scans (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  lead_id uuid NOT NULL REFERENCES public.leads(id) ON DELETE CASCADE,
  workspace_owner_id uuid NOT NULL,
  requested_by uuid NOT NULL,
  range_days integer CHECK (range_days IS NULL OR range_days IN (1, 2, 3, 4, 7)),
  range_start timestamptz,
  range_end timestamptz NOT NULL,
  status text NOT NULL DEFAULT 'processing' CHECK (status IN ('processing', 'completed', 'failed')),
  message_count integer NOT NULL DEFAULT 0 CHECK (message_count >= 0),
  summary text NOT NULL DEFAULT '',
  tasks jsonb NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(tasks) = 'array'),
  tip text NOT NULL DEFAULT '',
  error text,
  created_at timestamptz NOT NULL DEFAULT now(),
  completed_at timestamptz
);
CREATE INDEX lead_whatsapp_scans_lead_idx ON public.lead_whatsapp_scans (lead_id, created_at DESC);
CREATE INDEX lead_whatsapp_scans_workspace_idx ON public.lead_whatsapp_scans (workspace_owner_id, created_at DESC);
GRANT SELECT ON public.lead_whatsapp_scans TO authenticated;
GRANT ALL ON public.lead_whatsapp_scans TO service_role;
ALTER TABLE public.lead_whatsapp_scans ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Workspace members read client WhatsApp scans" ON public.lead_whatsapp_scans
  FOR SELECT TO authenticated USING (public.can_access_workspace_owner(workspace_owner_id));
ALTER TABLE public.personal_whatsapp_message_log ADD COLUMN lead_id uuid REFERENCES public.leads(id) ON DELETE SET NULL;
CREATE INDEX personal_whatsapp_message_log_lead_idx ON public.personal_whatsapp_message_log (lead_id, provider_timestamp DESC);