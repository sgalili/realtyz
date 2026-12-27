-- Invitation stack: each item may carry its own send time (equal gaps inside a chosen window),
-- and saved recurring schedules (for example 100 a day between 15:00 and 18:00).
ALTER TABLE public.broker_invite_queue ADD COLUMN IF NOT EXISTS send_after timestamptz;
CREATE INDEX IF NOT EXISTS broker_invite_queue_send_after_idx ON public.broker_invite_queue(channel, status, send_after);

CREATE TABLE IF NOT EXISTS public.broker_invite_schedules (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  channel text NOT NULL DEFAULT 'whatsapp' CHECK (channel IN ('whatsapp','email')),
  daily_count int NOT NULL CHECK (daily_count BETWEEN 1 AND 200),
  start_minute int NOT NULL CHECK (start_minute BETWEEN 0 AND 1439),
  end_minute int NOT NULL CHECK (end_minute BETWEEN 1 AND 1440),
  weekdays int[] NOT NULL DEFAULT '{0,1,2,3,4}',
  active boolean NOT NULL DEFAULT true,
  last_run_on date,
  created_by uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (end_minute > start_minute)
);
GRANT ALL ON public.broker_invite_schedules TO service_role;
ALTER TABLE public.broker_invite_schedules ENABLE ROW LEVEL SECURITY;
-- Read and written only by the server functions (service role) after a Super Admin check.
REVOKE ALL ON public.broker_invite_schedules FROM anon, authenticated;

-- Claim: an item with a send time waits for it; outside the regular window only timed items are claimed.
DROP FUNCTION IF EXISTS public.claim_broker_invite_queue(text, int);
CREATE OR REPLACE FUNCTION public.claim_broker_invite_queue(_channel text, _limit int, _timed_only boolean DEFAULT false)
RETURNS TABLE(id uuid, broker_id uuid, created_by uuid) LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
 IF auth.role() IS DISTINCT FROM 'service_role' THEN RAISE EXCEPTION 'forbidden' USING ERRCODE='42501'; END IF;
 UPDATE public.broker_invite_queue q SET status='queued', updated_at=now() WHERE q.channel=_channel AND q.status='sending' AND q.updated_at < now()-interval '15 minutes';
 RETURN QUERY
 UPDATE public.broker_invite_queue q SET status='sending', updated_at=now()
  WHERE q.id IN (
   SELECT x.id FROM public.broker_invite_queue x
    WHERE x.channel=_channel AND x.status='queued'
      AND (x.send_after IS NULL OR x.send_after <= now())
      AND (NOT _timed_only OR x.send_after IS NOT NULL)
      AND (_channel<>'whatsapp' OR EXISTS(SELECT 1 FROM public.broker_whatsapp_contacts c WHERE c.broker_id=x.broker_id AND c.workspace_owner_id=x.broker_id))
    ORDER BY coalesce(x.send_after, x.created_at), x.id LIMIT greatest(1,least(_limit,50)) FOR UPDATE SKIP LOCKED)
 RETURNING q.id, q.broker_id, q.created_by;
END $$;
REVOKE ALL ON FUNCTION public.claim_broker_invite_queue(text,int,boolean) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_broker_invite_queue(text,int,boolean) TO service_role;

INSERT INTO public.deploy_migrations_applied(name) VALUES ('20261228170000_broker_invite_schedule') ON CONFLICT DO NOTHING;