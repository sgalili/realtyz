-- Last message per client for the buyers / sellers cards. SECURITY INVOKER: the caller's own RLS on
-- messages and chat_history decides which clients answer (only the current workspace's).
CREATE OR REPLACE FUNCTION public.leads_last_message(_lead_ids uuid[])
RETURNS TABLE(lead_id uuid, content text, direction text, channel text, created_at timestamptz, status text)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path = public AS $$
  SELECT ids.id, last.content, last.direction, last.channel, last.created_at, last.status
  FROM unnest(_lead_ids[1:200]) AS ids(id)
  CROSS JOIN LATERAL (
    SELECT * FROM (
      (SELECT m.content, m.direction, coalesce(m.channel, m.platform) AS channel, m.created_at,
              nullif(m.metadata->>'status', '') AS status
         FROM public.messages m WHERE m.lead_id = ids.id ORDER BY m.created_at DESC LIMIT 1)
      UNION ALL
      (SELECT c.content, CASE WHEN c.role = 'user' THEN 'inbound' ELSE 'outbound' END, 'rita', c.created_at, NULL
         FROM public.chat_history c WHERE c.lead_id = ids.id ORDER BY c.created_at DESC LIMIT 1)
    ) both_sources ORDER BY created_at DESC LIMIT 1
  ) last;
$$;
GRANT EXECUTE ON FUNCTION public.leads_last_message(uuid[]) TO authenticated;
CREATE INDEX IF NOT EXISTS idx_messages_lead_created ON public.messages (lead_id, created_at DESC);
NOTIFY pgrst, 'reload schema';
INSERT INTO public.deploy_migrations_applied(name) VALUES ('20261223400000_leads_last_message') ON CONFLICT DO NOTHING;
