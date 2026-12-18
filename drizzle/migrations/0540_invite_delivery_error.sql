-- The reason WhatsApp gave when an invitation or a Rita message was not delivered, shown on the expanded card in users management.
ALTER TABLE public.broker_invitation_sends ADD COLUMN IF NOT EXISTS delivery_error jsonb;
ALTER TABLE public.rita_live_messages ADD COLUMN IF NOT EXISTS delivery_error jsonb;

DROP FUNCTION IF EXISTS public.admin_invite_delivery();
CREATE FUNCTION public.admin_invite_delivery()
RETURNS TABLE(user_id uuid, status text, status_at timestamptz, error jsonb)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
  SELECT DISTINCT ON (x.user_id) x.user_id, x.status, x.status_at, x.error FROM (
    SELECT b.broker_id AS user_id,
           coalesce(b.delivery_status, 'sent') AS status,
           coalesce(b.delivery_status_at, b.created_at) AS status_at,
           b.delivery_error AS error,
           b.created_at AS sent_at
    FROM public.broker_invitation_sends b
    WHERE b.message_id IS NOT NULL AND b.status IN ('accepted','sent')
    UNION ALL
    SELECT s.user_id,
           coalesce(m.delivery_status, 'sent'),
           coalesce(m.delivery_status_at, m.created_at),
           m.delivery_error,
           m.created_at
    FROM public.rita_live_messages m JOIN public.rita_live_sessions s ON s.id = m.session_id
    WHERE m.role = 'assistant' AND m.external_id IS NOT NULL AND s.user_id IS NOT NULL
  ) x
  WHERE public.has_role(auth.uid(),'super_admin')
  ORDER BY x.user_id, x.sent_at DESC;
$$;
REVOKE ALL ON FUNCTION public.admin_invite_delivery() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_invite_delivery() TO authenticated;
INSERT INTO public.deploy_migrations_applied(name) VALUES ('20261219080000_invite_delivery_error') ON CONFLICT DO NOTHING;
