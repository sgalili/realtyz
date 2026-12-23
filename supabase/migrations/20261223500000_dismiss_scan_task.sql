-- Removing one suggested task from a WhatsApp scan (the X on the suggestion, after a final confirmation).
CREATE OR REPLACE FUNCTION public.dismiss_lead_whatsapp_scan_task(_scan_id uuid, _task_id text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  _scan public.lead_whatsapp_scans%ROWTYPE;
  _tasks jsonb;
BEGIN
  IF (select auth.uid()) IS NULL THEN RAISE EXCEPTION 'authentication required'; END IF;
  SELECT * INTO _scan FROM public.lead_whatsapp_scans WHERE id = _scan_id FOR UPDATE;
  IF NOT FOUND OR NOT public.can_access_workspace_owner(_scan.workspace_owner_id) THEN
    RAISE EXCEPTION 'scan not found or access denied';
  END IF;
  SELECT COALESCE(jsonb_agg(value ORDER BY ord), '[]'::jsonb) INTO _tasks
    FROM jsonb_array_elements(_scan.tasks) WITH ORDINALITY AS entries(value, ord) WHERE value->>'id' <> _task_id;
  UPDATE public.lead_whatsapp_scans SET tasks = _tasks WHERE id = _scan.id;
  RETURN jsonb_build_object('task_id', _task_id, 'status', 'dismissed');
END;
$$;
REVOKE ALL ON FUNCTION public.dismiss_lead_whatsapp_scan_task(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.dismiss_lead_whatsapp_scan_task(uuid, text) TO authenticated;
NOTIFY pgrst, 'reload schema';
INSERT INTO public.deploy_migrations_applied(name) VALUES ('20261223500000_dismiss_scan_task') ON CONFLICT DO NOTHING;
