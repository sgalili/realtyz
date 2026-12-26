CREATE OR REPLACE FUNCTION public.sidebar_count_sources(_ws uuid)
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = public
AS $$
  SELECT jsonb_build_object(
    'threads', COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'id', l.id, 'full_name', l.full_name, 'phone_number', l.phone_number, 'email', l.email,
        'telegram_username', l.telegram_username, 'instagram_handle', l.instagram_handle,
        'instagram_psid', l.instagram_psid, 'messenger_id', l.messenger_id, 'messenger_psid', l.messenger_psid))
      FROM public.leads l
      WHERE l.workspace_owner_id = _ws
        AND (
          EXISTS (SELECT 1 FROM public.messages m WHERE m.lead_id = l.id)
          OR l.id::text IN (
            SELECT btrim(a.metadata->>'lead_id')
            FROM public.interaction_activity_log a
            WHERE a.workspace_owner_id = _ws
              AND a.action_type = 'crm_import_activity'
              AND jsonb_typeof(a.metadata) = 'object'
              AND a.metadata->>'lead_id' IS NOT NULL
          )
        )
    ), '[]'::jsonb),
    'orphan_phones', COALESCE((
      SELECT jsonb_agg(s.phone)
      FROM (
        SELECT DISTINCT m.metadata->>'sender_phone' AS phone
        FROM public.messages m
        WHERE m.lead_id IS NULL AND COALESCE(m.metadata->>'sender_phone', '') <> ''
      ) s
    ), '[]'::jsonb),
    'campaigns', COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'id', g.id, 'campaign_name', g.campaign_name, 'channel', g.channel, 'created_at', g.created_at,
        'status', g.status, 'series_id', g.series_id, 'group_ids', g.group_ids,
        'recipient_count', g.recipient_count, 'has_unsent', g.has_unsent))
      FROM (
        SELECT (array_agg(c.id ORDER BY c.id))[1] AS id,
               c.campaign_name, c.channel, c.created_at,
               (array_agg(c.status ORDER BY c.id) FILTER (WHERE COALESCE(c.status, '') <> ''))[1] AS status,
               (array_agg(c.series_id ORDER BY c.id) FILTER (WHERE c.series_id IS NOT NULL))[1] AS series_id,
               (array_agg(c.group_ids ORDER BY c.id))[1] AS group_ids,
               count(*) AS recipient_count,
               bool_or(lower(COALESCE(c.status, '')) IN ('scheduled', 'pending', 'queued')) AS has_unsent
        FROM public.campaign_logs c
        WHERE c.workspace_owner_id = _ws AND c.is_archived = false
        GROUP BY c.campaign_name, c.channel, c.created_at
      ) g
    ), '[]'::jsonb),
    'personal_wa_batches', (
      SELECT count(DISTINCT q.payload->>'wa_batch')
      FROM public.campaign_activity_queue q
      WHERE q.workspace_owner_id = _ws
        AND q.wa_instance_id IS NOT NULL
        AND COALESCE(q.payload->>'wa_batch', '') <> ''
    )
  );
$$;

REVOKE ALL ON FUNCTION public.sidebar_count_sources(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.sidebar_count_sources(uuid) TO authenticated, service_role;