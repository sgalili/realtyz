CREATE OR REPLACE FUNCTION public.lead_identity_keys(_lead public.leads)
RETURNS text[]
LANGUAGE sql
STABLE
SET search_path = public
AS $function$
  SELECT array_remove(array_agg(DISTINCT k), NULL)
  FROM (
    SELECT CASE
             WHEN coalesce(btrim(_lead.phone_number), '') <> ''
              AND right(regexp_replace(_lead.phone_number, '\D', '', 'g'), 9) NOT IN ('500000000', '501234567')
              AND right(regexp_replace(_lead.phone_number, '\D', '', 'g'), 9) !~ '^0+$'
             THEN 'p:' || right(regexp_replace(_lead.phone_number, '\D', '', 'g'), 9)
           END AS k
    UNION ALL
    SELECT CASE WHEN coalesce(btrim(_lead.email), '') <> ''
                THEN 'e:' || lower(btrim(_lead.email)) END
    UNION ALL
    SELECT CASE WHEN coalesce(btrim(_lead.messenger_id), '') <> ''
                THEN 'fb:' || btrim(_lead.messenger_id) END
    UNION ALL
    SELECT CASE WHEN coalesce(btrim(_lead.messenger_psid), '') <> ''
                THEN 'fb:' || btrim(_lead.messenger_psid) END
    UNION ALL
    SELECT CASE WHEN coalesce(btrim(_lead.instagram_psid), '') <> ''
                THEN 'ig:' || btrim(_lead.instagram_psid) END
    UNION ALL
    SELECT CASE WHEN coalesce(btrim(_lead.instagram_handle), '') <> ''
                THEN 's:' || public.social_identity_key(_lead.instagram_handle) END
    UNION ALL
    SELECT CASE WHEN coalesce(btrim(_lead.telegram_username), '') <> ''
                THEN 'tg:' || public.social_identity_key(_lead.telegram_username) END
    UNION ALL
    SELECT CASE WHEN coalesce(btrim(_lead.preferences->>'facebook_url'), '') <> ''
                THEN 's:' || public.social_identity_key(_lead.preferences->>'facebook_url') END
    UNION ALL
    SELECT CASE WHEN coalesce(btrim(_lead.preferences->>'linkedin_url'), '') <> ''
                THEN 's:' || public.social_identity_key(_lead.preferences->>'linkedin_url') END
    UNION ALL
    SELECT 's:' || public.social_identity_key(s->>'handle')
    FROM jsonb_array_elements(
           CASE WHEN jsonb_typeof(coalesce(_lead.preferences->'socials', '[]'::jsonb)) = 'array'
                THEN _lead.preferences->'socials' ELSE '[]'::jsonb END
         ) s
    WHERE coalesce(btrim(s->>'handle'), '') <> ''
  ) t;
$function$;

CREATE OR REPLACE FUNCTION public.leads_auto_dedupe()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $function$
DECLARE
  keys text[];
  other_id uuid;
  other_category text;
  primary_id uuid;
  dup_id uuid;
BEGIN
  IF pg_trigger_depth() > 1 THEN RETURN NULL; END IF;

  -- Detail and activity saves must not merge or delete a client when identity stayed unchanged.
  IF TG_OP = 'UPDATE' AND public.lead_identity_keys(OLD) IS NOT DISTINCT FROM public.lead_identity_keys(NEW) THEN
    RETURN NULL;
  END IF;

  keys := public.lead_identity_keys(NEW);
  IF keys IS NULL OR array_length(keys, 1) IS NULL THEN RETURN NULL; END IF;

  FOR other_id IN
    SELECT l.id
    FROM public.leads l
    WHERE l.id <> NEW.id
      AND coalesce(l.workspace_owner_id::text, '') = coalesce(NEW.workspace_owner_id::text, '')
      AND public.lead_identity_keys(l) && keys
    ORDER BY l.created_at ASC
  LOOP
    IF NOT EXISTS (SELECT 1 FROM public.leads WHERE id = NEW.id) THEN RETURN NULL; END IF;

    SELECT l.lead_category INTO other_category FROM public.leads l WHERE l.id = other_id;
    IF NOT FOUND THEN CONTINUE; END IF;

    -- Conflicting client types require explicit review rather than an automatic merge.
    IF coalesce(NEW.lead_category, '') <> ''
       AND coalesce(other_category, '') <> ''
       AND NEW.lead_category <> other_category THEN
      CONTINUE;
    END IF;

    SELECT CASE WHEN a.created_at <= b.created_at THEN a.id ELSE b.id END,
           CASE WHEN a.created_at <= b.created_at THEN b.id ELSE a.id END
      INTO primary_id, dup_id
    FROM public.leads a, public.leads b
    WHERE a.id = NEW.id AND b.id = other_id;

    -- JSON-backed task and activity references are not covered by physical lead_id columns.
    UPDATE public.scheduled_items
    SET metadata = jsonb_set(coalesce(metadata, '{}'::jsonb), '{lead_id}', to_jsonb(primary_id::text), false)
    WHERE workspace_owner_id = NEW.workspace_owner_id
      AND metadata->>'lead_id' = dup_id::text;

    UPDATE public.interaction_activity_log
    SET metadata = jsonb_set(coalesce(metadata, '{}'::jsonb), '{lead_id}', to_jsonb(primary_id::text), false),
        thread_key = CASE WHEN thread_key = 'lead:' || dup_id::text THEN 'lead:' || primary_id::text ELSE thread_key END
    WHERE workspace_owner_id = NEW.workspace_owner_id
      AND (metadata->>'lead_id' = dup_id::text OR thread_key = 'lead:' || dup_id::text);

    PERFORM public.merge_lead_pair(primary_id, dup_id);
  END LOOP;

  RETURN NULL;
END;
$function$;