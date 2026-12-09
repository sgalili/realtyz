ALTER TABLE public.lead_whatsapp_scans ADD COLUMN request_key uuid NOT NULL DEFAULT gen_random_uuid() UNIQUE;
ALTER TABLE public.lead_whatsapp_scans ADD COLUMN imported_count integer NOT NULL DEFAULT 0 CHECK (imported_count >= 0);

CREATE OR REPLACE FUNCTION public.approve_lead_whatsapp_scan_task(_scan_id uuid, _task_id text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _scan public.lead_whatsapp_scans%ROWTYPE;
  _task jsonb;
  _tasks jsonb;
  _item_id uuid;
  _existing uuid;
  _due timestamptz;
BEGIN
  IF (select auth.uid()) IS NULL THEN
    RAISE EXCEPTION 'authentication required';
  END IF;
  SELECT * INTO _scan FROM public.lead_whatsapp_scans WHERE id = _scan_id FOR UPDATE;
  IF NOT FOUND OR NOT public.can_access_workspace_owner(_scan.workspace_owner_id) THEN
    RAISE EXCEPTION 'scan not found or access denied';
  END IF;
  SELECT value INTO _task FROM jsonb_array_elements(_scan.tasks) WHERE value->>'id' = _task_id LIMIT 1;
  IF _task IS NULL THEN
    RAISE EXCEPTION 'task not found';
  END IF;
  IF NULLIF(_task->>'scheduled_item_id', '') IS NOT NULL THEN
    RETURN jsonb_build_object('task_id', _task_id, 'scheduled_item_id', _task->>'scheduled_item_id', 'status', 'saved');
  END IF;
  _due := COALESCE(NULLIF(_task->>'due_at', '')::timestamptz, now() + interval '1 hour');
  INSERT INTO public.scheduled_items (user_id, workspace_owner_id, title, content, item_type, channel, status, scheduled_for, metadata)
  VALUES (
    (select auth.uid()), _scan.workspace_owner_id, left(_task->>'title', 120), _task->>'title', 'task', 'internal', 'pending', _due,
    jsonb_build_object('lead_id', _scan.lead_id, 'priority', 'medium', 'action_type', COALESCE(NULLIF(_task->>'action_type', ''), 'follow_up'), 'calendar_sync', true, 'source', 'whatsapp_scan', 'whatsapp_scan_id', _scan.id, 'whatsapp_scan_task_id', _task->>'id')
  ) RETURNING id INTO _item_id;
  SELECT COALESCE(jsonb_agg(CASE WHEN value->>'id' = _task_id THEN jsonb_set(jsonb_set(value, '{status}', '"saved"'::jsonb), '{scheduled_item_id}', to_jsonb(_item_id::text)) ELSE value END ORDER BY ord), '[]'::jsonb)
  INTO _tasks FROM jsonb_array_elements(_scan.tasks) WITH ORDINALITY AS entries(value, ord);
  UPDATE public.lead_whatsapp_scans SET tasks = _tasks WHERE id = _scan.id;
  RETURN jsonb_build_object('task_id', _task_id, 'scheduled_item_id', _item_id, 'status', 'saved');
END;
$$;
REVOKE EXECUTE ON FUNCTION public.approve_lead_whatsapp_scan_task(uuid, text) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.approve_lead_whatsapp_scan_task(uuid, text) TO authenticated, service_role;