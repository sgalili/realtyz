CREATE OR REPLACE FUNCTION public.lead_timeline_counts(_lead_ids uuid[])
RETURNS TABLE(lead_id uuid, events integer)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path = public AS $$
  SELECT l.id,
    (CASE WHEN l.created_at IS NOT NULL THEN 1 ELSE 0 END
    + (SELECT count(*) FROM messages m WHERE m.lead_id = l.id AND m.created_at IS NOT NULL)
    + (SELECT count(*) FROM meetings mt WHERE mt.lead_id = l.id AND mt.starts_at IS NOT NULL)
    + (SELECT count(*) FROM closing_documents d WHERE d.lead_id = l.id)
    + (SELECT count(*) FROM scheduled_items s WHERE s.metadata->>'lead_id' = l.id::text AND s.scheduled_for IS NOT NULL AND coalesce(s.item_type,'') <> 'social_post')
    + (SELECT count(*) FROM interaction_activity_log a WHERE a.workspace_owner_id = l.workspace_owner_id
        AND (a.thread_key = 'lead:' || l.id::text OR a.metadata->>'lead_id' = l.id::text) AND a.created_at IS NOT NULL
        AND NOT (a.action_type IN ('signature_request','signature_signed') AND EXISTS (SELECT 1 FROM closing_documents d2 WHERE d2.lead_id = l.id AND d2.id::text = a.metadata->>'document_id')))
    )::int
  FROM leads l WHERE l.id = ANY(_lead_ids);
$$;
REVOKE EXECUTE ON FUNCTION public.lead_timeline_counts(uuid[]) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.lead_timeline_counts(uuid[]) TO authenticated, service_role;