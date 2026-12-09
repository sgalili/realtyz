CREATE OR REPLACE FUNCTION public.advance_tour_from_agreement()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $function$
DECLARE
  _stage text;
  _tour_id text;
BEGIN
  IF NEW.lead_id IS NULL OR NEW.template_key IS DISTINCT FROM 'tour_agreement' THEN RETURN NEW; END IF;
  _tour_id := coalesce(NEW.fields->>'tour_id', '');
  IF _tour_id !~ '^[0-9a-fA-F-]{36}$' THEN RETURN NEW; END IF;
  IF NEW.status = 'signed' OR NEW.signed_at IS NOT NULL THEN
    _stage := 'agreement_signed';
  ELSIF NEW.sent_at IS NOT NULL THEN
    _stage := 'agreement_sent';
  ELSE
    RETURN NEW;
  END IF;
  UPDATE public.property_tours t
  SET lifecycle_stage = _stage
  WHERE t.id = _tour_id::uuid
    AND t.lead_id = NEW.lead_id
    AND t.owner_id = NEW.workspace_owner_id
    AND t.status <> 'cancelled'
    AND t.lifecycle_stage IN (
      'scheduled', 'invite_sent',
      CASE WHEN _stage = 'agreement_signed' THEN 'agreement_sent' END
    )
    AND t.lifecycle_stage <> _stage;
  RETURN NEW;
END
$function$;

CREATE OR REPLACE FUNCTION public.summarize_property_tour_on_client()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $function$
DECLARE
  _when text := to_char(NEW.scheduled_at AT TIME ZONE coalesce(NEW.timezone, 'Asia/Jerusalem'), 'DD/MM/YYYY HH24:MI');
  _where text := coalesce(NEW.property_address, NEW.property_title, 'נכס');
  _line text;
BEGIN
  IF NEW.lead_id IS NULL OR NEW.metadata->>'source' IN ('rita', 'legacy_backfill') THEN
    RETURN NEW;
  END IF;
  _line := 'תיאום סיור: ' || _where || ', ' || _when;
  UPDATE public.leads
  SET notes = CASE WHEN coalesce(notes, '') = '' THEN _line ELSE notes || E'\n' || _line END,
      last_interaction_at = now()
  WHERE id = NEW.lead_id
    AND workspace_owner_id = NEW.owner_id
    AND position(_line IN coalesce(notes, '')) = 0;
  RETURN NEW;
EXCEPTION WHEN OTHERS THEN
  RETURN NEW;
END
$function$;

DROP TRIGGER IF EXISTS trg_summarize_property_tour_client ON public.property_tours;
CREATE TRIGGER trg_summarize_property_tour_client
AFTER INSERT ON public.property_tours
FOR EACH ROW EXECUTE FUNCTION public.summarize_property_tour_on_client();

WITH matches AS (
  SELECT d.id AS document_id, (array_agg(t.id))[1] AS tour_id, count(t.id) AS match_count
  FROM public.closing_documents d
  JOIN public.property_tours t
    ON t.lead_id = d.lead_id
   AND t.owner_id = d.workspace_owner_id
   AND (d.listing_id IS NULL OR t.listing_id = d.listing_id)
   AND (
     d.fields->>'tour_date' IS NULL
     OR (
       d.fields->>'tour_date' ~ '^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}'
       AND (
         t.scheduled_at = (d.fields->>'tour_date')::timestamptz
         OR t.scheduled_at AT TIME ZONE 'Asia/Jerusalem' = (d.fields->>'tour_date')::timestamp
       )
     )
   )
  WHERE d.template_key = 'tour_agreement'
    AND NOT coalesce(d.fields, '{}'::jsonb) ? 'tour_id'
  GROUP BY d.id
), unique_matches AS (
  SELECT document_id, tour_id FROM matches WHERE match_count = 1
)
UPDATE public.closing_documents d
SET fields = coalesce(d.fields, '{}'::jsonb) || jsonb_build_object('tour_id', u.tour_id)
FROM unique_matches u
WHERE d.id = u.document_id;