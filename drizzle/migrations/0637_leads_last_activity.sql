-- Last activity (other than messages, which have their own line) per client, for the buyers / sellers cards.
-- SECURITY INVOKER: the caller's own RLS decides what answers (the current workspace only).
CREATE OR REPLACE FUNCTION public.leads_last_activity(_lead_ids uuid[])
RETURNS TABLE(lead_id uuid, kind text, content text, created_at timestamptz)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path = public AS $$
  SELECT ids.id, last.kind, last.content, last.created_at
  FROM unnest(_lead_ids[1:200]) AS ids(id)
  CROSS JOIN LATERAL (
    SELECT * FROM (
      (SELECT 'task'::text AS kind, coalesce(nullif(s.title, ''), s.content) AS content, s.created_at
         FROM public.scheduled_items s
        WHERE s.metadata->>'lead_id' = ids.id::text AND coalesce(s.item_type, '') <> 'social_post'
        ORDER BY s.created_at DESC LIMIT 1)
      UNION ALL
      (SELECT 'meeting', coalesce(nullif(mt.title, ''), mt.description), mt.created_at
         FROM public.meetings mt WHERE mt.lead_id = ids.id ORDER BY mt.created_at DESC LIMIT 1)
      UNION ALL
      (SELECT 'activity', a.content, a.created_at
         FROM public.interaction_activity_log a
        WHERE (a.thread_key = 'lead:' || ids.id::text OR a.metadata->>'lead_id' = ids.id::text) AND nullif(a.content, '') IS NOT NULL
        ORDER BY a.created_at DESC LIMIT 1)
    ) sources WHERE content IS NOT NULL ORDER BY created_at DESC LIMIT 1
  ) last;
$$;
GRANT EXECUTE ON FUNCTION public.leads_last_activity(uuid[]) TO authenticated;
NOTIFY pgrst, 'reload schema';
INSERT INTO public.deploy_migrations_applied(name) VALUES ('20261223600000_leads_last_activity') ON CONFLICT DO NOTHING;
