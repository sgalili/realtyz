WITH updated AS (
  UPDATE public.property_tours
  SET ends_at = coalesce(ends_at, scheduled_at + interval '45 minutes'),
      location = coalesce(location, property_address)
  WHERE ends_at IS NULL OR location IS NULL
  RETURNING id
)
SELECT public.enqueue_calendar_autosync('property_tours', t.id)
FROM public.property_tours t
WHERE t.scheduled_at IS NOT NULL
  AND t.google_event_id IS NULL
  AND lower(coalesce(t.status, '')) NOT IN ('cancelled', 'canceled')
  AND NOT EXISTS (SELECT 1 FROM updated WHERE updated.id = t.id);