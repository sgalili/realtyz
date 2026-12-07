ALTER TABLE public.leads
  ADD COLUMN IF NOT EXISTS received_at timestamp with time zone;

ALTER TABLE public.leads
  ADD COLUMN IF NOT EXISTS received_at_has_time boolean NOT NULL DEFAULT true;

COMMENT ON COLUMN public.leads.received_at IS 'Original lead receipt timestamp; null when an imported lead has no known source date.';
COMMENT ON COLUMN public.leads.received_at_has_time IS 'Whether received_at includes a source-known time rather than a date-only midnight placeholder.';

WITH imported_source AS (
  SELECT
    l.id,
    COALESCE(
      NULLIF(l.preferences->'crm_import'->'data'->>'תאריך קשר ראשון', ''),
      NULLIF(l.preferences->'crm_import'->'data'->>'תאריך שיחה', ''),
      NULLIF(l.preferences->'crm_import'->'data'->>'תאריך שיחה אחרונה', '')
    ) AS source_date,
    (REGEXP_MATCH(
      COALESCE(l.preferences->'crm_import'->'data'->>'שעת פנייה', ''),
      '(?:^|\D)((?:[01]\d|2[0-3]):[0-5]\d)(?:\D|$)'
    ))[1] AS source_time
  FROM public.leads l
  WHERE l.preferences ? 'crm_import'
)
UPDATE public.leads l
SET
  received_at = CASE
    WHEN s.source_date ~ '^\d{4}-\d{2}-\d{2}$'
      THEN ((s.source_date || ' ' || COALESCE(s.source_time, '00:00') || ':00')::timestamp AT TIME ZONE 'Asia/Jerusalem')
    ELSE NULL
  END,
  received_at_has_time = s.source_time IS NOT NULL
FROM imported_source s
WHERE l.id = s.id;

UPDATE public.leads
SET received_at = created_at,
    received_at_has_time = true
WHERE received_at IS NULL
  AND NOT (preferences ? 'crm_import');

ALTER TABLE public.leads
  ALTER COLUMN received_at SET DEFAULT now();