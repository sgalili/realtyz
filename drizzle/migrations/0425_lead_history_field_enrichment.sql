CREATE TABLE public.lead_field_enrichments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  lead_id UUID NOT NULL REFERENCES public.leads(id) ON DELETE CASCADE,
  workspace_owner_id UUID NOT NULL,
  field_key TEXT NOT NULL CHECK (field_key IN ('city', 'address', 'desired_city', 'search_areas', 'neighborhood', 'budget_max', 'budget_range', 'rooms', 'rooms_min', 'property_type', 'requirements', 'sqm_min', 'move_in_date')),
  field_value JSONB NOT NULL,
  source_type TEXT NOT NULL CHECK (source_type IN ('message', 'chat', 'activity', 'note', 'import')),
  source_label TEXT NOT NULL,
  source_id TEXT,
  source_channel TEXT,
  source_at TIMESTAMPTZ,
  evidence TEXT NOT NULL,
  verification_status TEXT NOT NULL DEFAULT 'pending' CHECK (verification_status IN ('pending', 'verified')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  verified_at TIMESTAMPTZ,
  verified_by UUID,
  UNIQUE (lead_id, field_key)
);

CREATE INDEX lead_field_enrichments_workspace_idx ON public.lead_field_enrichments(workspace_owner_id, verification_status);

GRANT SELECT ON public.lead_field_enrichments TO authenticated;
GRANT ALL ON public.lead_field_enrichments TO service_role;

ALTER TABLE public.lead_field_enrichments ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Authorized workspace users can read lead enrichment sources"
ON public.lead_field_enrichments
FOR SELECT
TO authenticated
USING (public.can_access_workspace_owner(workspace_owner_id));

CREATE OR REPLACE FUNCTION public.apply_lead_history_enrichment(_lead_id UUID, _candidates JSONB)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_lead public.leads%ROWTYPE;
  v_candidate JSONB;
  v_field TEXT;
  v_value JSONB;
  v_existing JSONB;
  v_applied JSONB := '[]'::JSONB;
  v_skipped JSONB := '[]'::JSONB;
  v_text TEXT;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;
  IF jsonb_typeof(_candidates) <> 'array' OR jsonb_array_length(_candidates) > 30 THEN
    RAISE EXCEPTION 'Invalid enrichment candidates';
  END IF;

  SELECT * INTO v_lead FROM public.leads WHERE id = _lead_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Lead not found';
  END IF;
  IF NOT public.can_access_workspace_owner(v_lead.workspace_owner_id) THEN
    RAISE EXCEPTION 'Forbidden';
  END IF;

  FOR v_candidate IN SELECT value FROM jsonb_array_elements(_candidates)
  LOOP
    v_field := v_candidate ->> 'fieldKey';
    v_value := v_candidate -> 'value';
    IF v_field NOT IN ('city', 'address', 'desired_city', 'search_areas', 'neighborhood', 'budget_max', 'budget_range', 'rooms', 'rooms_min', 'property_type', 'requirements', 'sqm_min', 'move_in_date') OR v_value IS NULL OR v_value = 'null'::jsonb THEN
      v_skipped := v_skipped || jsonb_build_object('fieldKey', v_field, 'reason', 'invalid');
      CONTINUE;
    END IF;

    IF v_field IN ('city', 'address') THEN
      v_text := CASE WHEN v_field = 'city' THEN v_lead.city ELSE v_lead.address END;
      IF NULLIF(btrim(v_text), '') IS NOT NULL THEN
        v_skipped := v_skipped || jsonb_build_object('fieldKey', v_field, 'reason', 'occupied');
        CONTINUE;
      END IF;
      IF jsonb_typeof(v_value) <> 'string' OR length(btrim(v_value #>> '{}')) > 300 THEN
        RAISE EXCEPTION 'Invalid native field value';
      END IF;
      IF v_field = 'city' THEN
        UPDATE public.leads SET city = v_value #>> '{}' WHERE id = _lead_id;
        v_lead.city := v_value #>> '{}';
      ELSE
        UPDATE public.leads SET address = v_value #>> '{}' WHERE id = _lead_id;
        v_lead.address := v_value #>> '{}';
      END IF;
    ELSE
      v_existing := COALESCE(v_lead.preferences, '{}'::jsonb) -> v_field;
      IF v_existing IS NOT NULL AND v_existing <> 'null'::jsonb AND NOT (jsonb_typeof(v_existing) = 'string' AND btrim(v_existing #>> '{}') = '') THEN
        v_skipped := v_skipped || jsonb_build_object('fieldKey', v_field, 'reason', 'occupied');
        CONTINUE;
      END IF;
      v_lead.preferences := jsonb_set(COALESCE(v_lead.preferences, '{}'::jsonb), ARRAY[v_field], v_value, true);
      UPDATE public.leads SET preferences = v_lead.preferences WHERE id = _lead_id;
    END IF;

    INSERT INTO public.lead_field_enrichments (
      lead_id, workspace_owner_id, field_key, field_value, source_type,
      source_label, source_id, source_channel, source_at, evidence
    ) VALUES (
      _lead_id, v_lead.workspace_owner_id, v_field, v_value,
      v_candidate ->> 'sourceType', v_candidate ->> 'sourceLabel',
      v_candidate ->> 'sourceId', v_candidate ->> 'sourceChannel',
      NULLIF(v_candidate ->> 'sourceAt', '')::timestamptz,
      left(COALESCE(v_candidate ->> 'evidence', ''), 1200)
    ) ON CONFLICT (lead_id, field_key) DO NOTHING;

    v_applied := v_applied || jsonb_build_object('fieldKey', v_field, 'value', v_value);
  END LOOP;

  RETURN jsonb_build_object('applied', v_applied, 'skipped', v_skipped);
END;
$$;

REVOKE EXECUTE ON FUNCTION public.apply_lead_history_enrichment(UUID, JSONB) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.apply_lead_history_enrichment(UUID, JSONB) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.verify_lead_field_enrichment(_enrichment_id UUID)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_owner UUID;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;
  SELECT workspace_owner_id INTO v_owner FROM public.lead_field_enrichments WHERE id = _enrichment_id;
  IF NOT FOUND OR NOT public.can_access_workspace_owner(v_owner) THEN
    RAISE EXCEPTION 'Forbidden';
  END IF;
  UPDATE public.lead_field_enrichments
  SET verification_status = 'verified', verified_at = now(), verified_by = auth.uid()
  WHERE id = _enrichment_id AND verification_status = 'pending';
  RETURN FOUND;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.verify_lead_field_enrichment(UUID) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.verify_lead_field_enrichment(UUID) TO authenticated, service_role;