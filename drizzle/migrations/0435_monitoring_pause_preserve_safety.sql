CREATE OR REPLACE FUNCTION public.control_monitoring_activity(_ws uuid, _paused boolean, _confirmed boolean DEFAULT false) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _instance text;
BEGIN
 IF auth.uid() IS NULL OR NOT public.ws_current_access(_ws) THEN RAISE EXCEPTION 'אין הרשאה לסביבת העבודה'; END IF;
 IF NOT _paused AND NOT _confirmed THEN RAISE EXCEPTION 'נדרש אישור מפורש לחידוש פעילות'; END IF;
 INSERT INTO public.monitoring_activity_controls(workspace_owner_id, paused, changed_by) VALUES (_ws, _paused, auth.uid()) ON CONFLICT (workspace_owner_id) DO UPDATE SET paused = EXCLUDED.paused, changed_by = EXCLUDED.changed_by, changed_at = now();
 IF _paused THEN
 SELECT green_api_instance_id INTO _instance FROM public.workspace_whatsapp_settings WHERE workspace_owner_id = _ws;
 IF _instance IS NOT NULL THEN
 INSERT INTO public.personal_whatsapp_campaign_limits(instance_id, workspace_owner_id, paused, pause_reason) VALUES (_instance, _ws, true, 'user_paused') ON CONFLICT (instance_id) DO NOTHING;
 END IF;
 UPDATE public.personal_whatsapp_campaign_limits SET pause_reason = CASE WHEN paused AND pause_reason IS DISTINCT FROM 'user_paused' THEN COALESCE(pause_reason, 'safety_review') ELSE 'user_paused' END, paused = true WHERE workspace_owner_id = _ws;
 ELSE
 UPDATE public.personal_whatsapp_campaign_limits SET paused = false, pause_reason = NULL WHERE workspace_owner_id = _ws AND pause_reason = 'user_paused';
 END IF;
 RETURN _paused;
END; $$;
REVOKE ALL ON FUNCTION public.control_monitoring_activity(uuid, boolean, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.control_monitoring_activity(uuid, boolean, boolean) TO authenticated;