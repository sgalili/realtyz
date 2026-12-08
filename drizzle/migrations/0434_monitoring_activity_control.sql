CREATE TABLE public.monitoring_activity_controls (workspace_owner_id uuid PRIMARY KEY, paused boolean NOT NULL DEFAULT false, changed_by uuid, changed_at timestamptz NOT NULL DEFAULT now());
GRANT SELECT ON public.monitoring_activity_controls TO authenticated;
GRANT ALL ON public.monitoring_activity_controls TO service_role;
ALTER TABLE public.monitoring_activity_controls ENABLE ROW LEVEL SECURITY;
CREATE POLICY monitoring_controls_read ON public.monitoring_activity_controls FOR SELECT TO authenticated USING (public.ws_current_access(workspace_owner_id));
CREATE FUNCTION public.monitoring_activity_paused(_ws uuid) RETURNS boolean LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
 IF auth.role() <> 'service_role' AND (auth.uid() IS NULL OR NOT public.ws_current_access(_ws)) THEN RAISE EXCEPTION 'אין הרשאה לסביבת העבודה'; END IF;
 RETURN COALESCE((SELECT paused FROM public.monitoring_activity_controls WHERE workspace_owner_id = _ws), false);
END; $$;
REVOKE ALL ON FUNCTION public.monitoring_activity_paused(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.monitoring_activity_paused(uuid) TO authenticated, service_role;
CREATE FUNCTION public.control_monitoring_activity(_ws uuid, _paused boolean, _confirmed boolean DEFAULT false) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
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
 UPDATE public.personal_whatsapp_campaign_limits SET paused = true, pause_reason = 'user_paused' WHERE workspace_owner_id = _ws;
 ELSE
 UPDATE public.personal_whatsapp_campaign_limits SET paused = false, pause_reason = NULL WHERE workspace_owner_id = _ws AND pause_reason = 'user_paused';
 END IF;
 RETURN _paused;
END; $$;
REVOKE ALL ON FUNCTION public.control_monitoring_activity(uuid, boolean, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.control_monitoring_activity(uuid, boolean, boolean) TO authenticated;
CREATE FUNCTION public.guard_monitoring_dispatch() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
 IF EXISTS (SELECT 1 FROM public.monitoring_activity_controls WHERE workspace_owner_id = NEW.workspace_owner_id AND paused) AND ((TG_TABLE_NAME = 'fb_monitor_runs' AND NEW.status IN ('queued', 'running')) OR (TG_TABLE_NAME = 'fb_monitor_outbox' AND NEW.status IN ('queued', 'sending')) OR (TG_TABLE_NAME = 'wa_group_monitor_findings' AND NEW.status = 'sending')) THEN RAISE EXCEPTION 'הניטור והפעילויות מושהים'; END IF;
 RETURN NEW;
END; $$;
REVOKE ALL ON FUNCTION public.guard_monitoring_dispatch() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER guard_monitoring_runs BEFORE INSERT OR UPDATE OF status ON public.fb_monitor_runs FOR EACH ROW EXECUTE FUNCTION public.guard_monitoring_dispatch();
CREATE TRIGGER guard_monitoring_outbox BEFORE INSERT OR UPDATE OF status ON public.fb_monitor_outbox FOR EACH ROW EXECUTE FUNCTION public.guard_monitoring_dispatch();
CREATE TRIGGER guard_monitoring_wa_reply BEFORE UPDATE OF status ON public.wa_group_monitor_findings FOR EACH ROW EXECUTE FUNCTION public.guard_monitoring_dispatch();