CREATE OR REPLACE FUNCTION public.claim_task_whatsapp_reminder(_task uuid, _worker text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $function$
DECLARE
  r public.scheduled_items;
  v_recipient text;
  v_phone text;
  v_recipient_name text;
  v_lead_name text;
  v_lead_id_text text;
BEGIN
  SELECT * INTO r FROM public.scheduled_items WHERE id = _task FOR UPDATE;
  IF r.id IS NULL
     OR r.item_type <> 'task'
     OR r.status NOT IN ('pending', 'open', 'scheduled')
     OR r.scheduled_for IS NULL
     OR r.scheduled_for > now() + interval '5 minutes'
     OR r.scheduled_for < now() - interval '1 hour'
     OR coalesce(r.metadata->>'whatsapp_reminder_sent_at', '') <> ''
     OR coalesce(r.metadata->>'whatsapp_reminder_status', '') IN ('accepted', 'review_required', 'missing_phone')
     OR (nullif(r.metadata->>'whatsapp_reminder_claimed_at', '') IS NOT NULL
         AND (r.metadata->>'whatsapp_reminder_claimed_at')::timestamptz > now() - interval '2 minutes') THEN
    RETURN NULL;
  END IF;

  v_recipient := r.metadata->>'whatsapp_reminder_recipient';
  IF v_recipient NOT IN ('client', 'owner') THEN RETURN NULL; END IF;

  v_lead_id_text := coalesce(r.metadata->>'lead_id', '');
  IF v_lead_id_text ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN
    SELECT l.full_name, l.phone_number
      INTO v_lead_name, v_phone
    FROM public.leads l
    WHERE l.id = v_lead_id_text::uuid
      AND l.workspace_owner_id = r.workspace_owner_id;
  END IF;

  IF v_recipient = 'owner' THEN
    SELECT p.phone, p.full_name INTO v_phone, v_recipient_name
    FROM public.profiles p
    WHERE p.id = r.workspace_owner_id;
  ELSE
    v_recipient_name := v_lead_name;
  END IF;

  v_lead_name := coalesce(v_lead_name, nullif(r.metadata->>'lead_name', ''));
  IF coalesce(btrim(v_phone), '') = '' THEN
    UPDATE public.scheduled_items
    SET metadata = coalesce(metadata, '{}'::jsonb) || jsonb_build_object('whatsapp_reminder_status', 'missing_phone')
    WHERE id = r.id;
    RETURN jsonb_build_object('task_id', r.id, 'error', 'missing_phone');
  END IF;

  UPDATE public.scheduled_items
  SET metadata = coalesce(metadata, '{}'::jsonb) || jsonb_build_object(
    'whatsapp_reminder_status', 'claimed',
    'whatsapp_reminder_claimed_at', now(),
    'whatsapp_reminder_worker', left(coalesce(_worker, 'task-reminder'), 100)
  )
  WHERE id = r.id;

  RETURN jsonb_build_object(
    'task_id', r.id,
    'recipient', v_recipient,
    'recipient_name', v_recipient_name,
    'lead_name', v_lead_name,
    'phone', v_phone,
    'title', coalesce(nullif(r.content, ''), r.title, 'משימה'),
    'scheduled_for', r.scheduled_for,
    'tenant_id', r.workspace_owner_id
  );
END;
$function$;

CREATE OR REPLACE FUNCTION public.finish_task_whatsapp_reminder(_task uuid, _status text, _message_id text DEFAULT NULL)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $function$
BEGIN
  IF _status NOT IN ('accepted', 'review_required', 'missing_phone') THEN
    RAISE EXCEPTION 'unsupported task reminder status';
  END IF;
  UPDATE public.scheduled_items
  SET metadata = coalesce(metadata, '{}'::jsonb) || jsonb_build_object(
    'whatsapp_reminder_status', _status,
    'whatsapp_reminder_sent_at', CASE WHEN _status = 'accepted' THEN now() ELSE NULL END,
    'whatsapp_reminder_message_id', CASE WHEN _status = 'accepted' THEN _message_id ELSE NULL END,
    'whatsapp_reminder_claimed_at', NULL
  )
  WHERE id = _task;
END;
$function$;

REVOKE EXECUTE ON FUNCTION public.claim_task_whatsapp_reminder(uuid, text) FROM public, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.finish_task_whatsapp_reminder(uuid, text, text) FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_task_whatsapp_reminder(uuid, text) TO service_role;
GRANT EXECUTE ON FUNCTION public.finish_task_whatsapp_reminder(uuid, text, text) TO service_role;