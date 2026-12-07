CREATE OR REPLACE FUNCTION public.import_crm_leads(_rows jsonb)
RETURNS TABLE(id uuid)
LANGUAGE plpgsql SECURITY INVOKER SET search_path=public
AS $$
DECLARE
  v_ws uuid := public.current_workspace_owner();
  r jsonb;
  v_id uuid;
  v_phone text;
  v_data jsonb;
  v_raw text;
  v_date text;
  v_time text;
  v_received_at timestamp with time zone;
  v_has_time boolean;
BEGIN
  IF auth.uid() IS NULL OR NOT public.ws_current_access(v_ws) THEN
    RAISE EXCEPTION 'workspace_access_denied';
  END IF;
  IF jsonb_typeof(_rows) IS DISTINCT FROM 'array' OR jsonb_array_length(_rows)>1000 THEN
    RAISE EXCEPTION 'invalid_import_batch';
  END IF;

  FOR r IN SELECT value FROM jsonb_array_elements(_rows) LOOP
    v_id := NULL;
    v_received_at := NULL;
    v_has_time := true;
    v_phone := btrim(r->>'phone_number');
    IF v_phone IS NULL OR v_phone='' THEN
      RAISE EXCEPTION 'missing_phone_number';
    END IF;

    v_raw := NULLIF(btrim(r->>'received_at'), '');
    IF v_raw IS NOT NULL THEN
      BEGIN
        v_received_at := v_raw::timestamp with time zone;
        v_has_time := v_raw !~ '^\d{4}-\d{2}-\d{2}$';
      EXCEPTION WHEN OTHERS THEN
        v_received_at := NULL;
        v_has_time := true;
      END;
    END IF;

    IF v_received_at IS NULL THEN
      v_data := COALESCE(
        r->'preferences'->'crm_import'->'data',
        r->'preferences'->'extra_fields',
        '{}'::jsonb
      );
      v_date := COALESCE(
        NULLIF(btrim(v_data->>'תאריך קבלת הליד'), ''),
        NULLIF(btrim(v_data->>'תאריך פנייה'), ''),
        NULLIF(btrim(v_data->>'תאריך קשר ראשון'), ''),
        NULLIF(btrim(v_data->>'תאריך שיחה'), ''),
        NULLIF(btrim(v_data->>'תאריך שיחה אחרונה'), '')
      );
      IF v_date ~ '^\d{4}-\d{2}-\d{2}$' THEN
        v_time := (REGEXP_MATCH(
          COALESCE(v_data->>'שעת קבלת הליד', v_data->>'שעת פנייה', ''),
          '(?:^|\D)((?:[01]\d|2[0-3]):[0-5]\d)(?:\D|$)'
        ))[1];
        BEGIN
          v_received_at := ((v_date || ' ' || COALESCE(v_time, '00:00') || ':00')::timestamp AT TIME ZONE 'Asia/Jerusalem');
          v_has_time := v_time IS NOT NULL;
        EXCEPTION WHEN OTHERS THEN
          v_received_at := NULL;
          v_has_time := true;
        END;
      END IF;
    END IF;

    INSERT INTO public.leads AS l (
      assigned_to, workspace_owner_id, phone_number, full_name, email, city,
      interest_tag, identity_number, agency_name, operating_area, notes, status,
      deal_type, preferences, received_at, received_at_has_time
    )
    VALUES (
      v_ws, v_ws, v_phone, r->>'full_name', nullif(r->>'email',''), r->>'city',
      r->>'interest_tag', r->>'identity_number', r->>'agency_name', r->>'operating_area',
      r->>'notes', coalesce(r->>'status','uploaded'), coalesce(nullif(r->>'deal_type',''),'sale'),
      coalesce(nullif(r->'preferences','null'::jsonb),'{}'::jsonb), v_received_at, v_has_time
    )
    ON CONFLICT (assigned_to, (btrim(phone_number))) WHERE phone_number IS NOT NULL AND btrim(phone_number)<>''
    DO UPDATE SET
      full_name=coalesce(nullif(EXCLUDED.full_name,''),l.full_name),
      email=coalesce(EXCLUDED.email,l.email),
      city=coalesce(nullif(EXCLUDED.city,''),l.city),
      interest_tag=coalesce(nullif(EXCLUDED.interest_tag,''),l.interest_tag),
      identity_number=coalesce(nullif(EXCLUDED.identity_number,''),l.identity_number),
      agency_name=coalesce(nullif(EXCLUDED.agency_name,''),l.agency_name),
      operating_area=coalesce(nullif(EXCLUDED.operating_area,''),l.operating_area),
      notes=coalesce(nullif(EXCLUDED.notes,''),l.notes),
      deal_type=coalesce(nullif(r->>'deal_type',''),l.deal_type),
      preferences=coalesce(l.preferences,'{}'::jsonb)||EXCLUDED.preferences,
      received_at=coalesce(l.received_at,EXCLUDED.received_at),
      received_at_has_time=CASE
        WHEN l.received_at IS NOT NULL THEN l.received_at_has_time
        ELSE EXCLUDED.received_at_has_time
      END
    WHERE l.workspace_owner_id=v_ws
    RETURNING l.id INTO v_id;

    IF v_id IS NULL THEN
      RAISE EXCEPTION 'import_conflict_outside_workspace';
    END IF;
    id:=v_id;
    RETURN NEXT;
  END LOOP;
END;
$$;

REVOKE ALL ON FUNCTION public.import_crm_leads(jsonb) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.import_crm_leads(jsonb) TO authenticated;