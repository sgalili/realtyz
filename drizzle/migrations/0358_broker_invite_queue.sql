CREATE TABLE public.broker_invite_queue (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  broker_id uuid NOT NULL,
  channel text NOT NULL CHECK (channel IN ('whatsapp','email')),
  batch_id uuid NOT NULL,
  status text NOT NULL DEFAULT 'queued' CHECK (status IN ('queued','sending','sent','failed','skipped','returned')),
  error text,
  created_by uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX broker_invite_queue_active_uniq ON public.broker_invite_queue (broker_id, channel) WHERE status <> 'returned';
CREATE INDEX broker_invite_queue_status_idx ON public.broker_invite_queue (status, created_at);
GRANT SELECT ON public.broker_invite_queue TO authenticated;
GRANT ALL ON public.broker_invite_queue TO service_role;
ALTER TABLE public.broker_invite_queue ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Super admins read invite queue" ON public.broker_invite_queue FOR SELECT TO authenticated
USING ((select public.has_role((select auth.uid()), 'super_admin')));