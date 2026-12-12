CREATE TABLE public.app_feedback (
 id uuid PRIMARY KEY,
 user_id uuid NOT NULL,
 topic text NOT NULL CHECK (char_length(topic) BETWEEN 1 AND 120),
 content text NOT NULL CHECK (char_length(content) BETWEEN 1 AND 3000),
 sender_name text NOT NULL,
 rendered_body text NOT NULL,
 whatsapp_result jsonb NOT NULL DEFAULT '{}'::jsonb,
 created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.app_feedback TO authenticated;
GRANT ALL ON public.app_feedback TO service_role;
ALTER TABLE public.app_feedback ENABLE ROW LEVEL SECURITY;
CREATE POLICY app_feedback_read ON public.app_feedback FOR SELECT TO authenticated USING (user_id = (select auth.uid()) OR (select public.has_role((select auth.uid()), 'super_admin')));
CREATE INDEX app_feedback_user_created_idx ON public.app_feedback(user_id, created_at DESC);

CREATE TABLE public.campaign_followup_preferences (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 workspace_owner_id uuid NOT NULL,
 user_id uuid NOT NULL,
 campaign_key text NOT NULL CHECK (char_length(campaign_key) BETWEEN 1 AND 300),
 channel text NOT NULL CHECK (char_length(channel) BETWEEN 1 AND 40),
 mode text NOT NULL DEFAULT 'off' CHECK (mode IN ('off','semi','autopilot')),
 identity text NOT NULL DEFAULT 'self' CHECK (identity IN ('self','rita')),
 updated_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(workspace_owner_id,user_id,campaign_key)
);
GRANT SELECT, INSERT, UPDATE ON public.campaign_followup_preferences TO authenticated;
GRANT ALL ON public.campaign_followup_preferences TO service_role;
ALTER TABLE public.campaign_followup_preferences ENABLE ROW LEVEL SECURITY;
CREATE POLICY campaign_followup_read ON public.campaign_followup_preferences FOR SELECT TO authenticated USING (user_id = (select auth.uid()) AND public.ws_current_access(workspace_owner_id));
CREATE POLICY campaign_followup_insert ON public.campaign_followup_preferences FOR INSERT TO authenticated WITH CHECK (user_id = (select auth.uid()) AND public.ws_current_access(workspace_owner_id));
CREATE POLICY campaign_followup_update ON public.campaign_followup_preferences FOR UPDATE TO authenticated USING (user_id = (select auth.uid()) AND public.ws_current_access(workspace_owner_id)) WITH CHECK (user_id = (select auth.uid()) AND public.ws_current_access(workspace_owner_id));
CREATE INDEX campaign_followup_user_workspace_idx ON public.campaign_followup_preferences(user_id,workspace_owner_id,updated_at DESC);

CREATE FUNCTION public.record_app_feedback(_id uuid, _user uuid, _topic text, _content text, _sender text, _body text) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE existing public.app_feedback; admin_row record;
BEGIN
 IF _user IS NULL OR NOT EXISTS(SELECT 1 FROM public.profiles WHERE id=_user) THEN RAISE EXCEPTION 'invalid_sender'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(_id::text,0));
 SELECT * INTO existing FROM public.app_feedback WHERE id=_id;
 IF FOUND THEN
  IF existing.user_id<>_user OR existing.topic<>_topic OR existing.content<>_content OR existing.rendered_body<>_body THEN RAISE EXCEPTION 'feedback_changed'; END IF;
  RETURN jsonb_build_object('created',false,'id',_id,'whatsapp',existing.whatsapp_result);
 END IF;
 IF NOT EXISTS(SELECT 1 FROM public.user_roles WHERE role='super_admin') THEN RAISE EXCEPTION 'missing_support_recipient'; END IF;
 INSERT INTO public.app_feedback(id,user_id,topic,content,sender_name,rendered_body) VALUES(_id,_user,_topic,_content,_sender,_body);
 FOR admin_row IN SELECT DISTINCT user_id FROM public.user_roles WHERE role='super_admin' LOOP
  INSERT INTO public.notifications(user_id,event_type,title,body,deep_link,channel,delivered)
  VALUES(admin_row.user_id,'app_feedback','פידבק חדש: '||_topic,_body,'/contact?feedback='||_id::text,'in_app',true);
 END LOOP;
 RETURN jsonb_build_object('created',true,'id',_id);
END $$;
REVOKE ALL ON FUNCTION public.record_app_feedback(uuid,uuid,text,text,text,text) FROM public,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.record_app_feedback(uuid,uuid,text,text,text,text) TO service_role;

CREATE POLICY app_feedback_notification_read ON public.notifications AS RESTRICTIVE FOR SELECT TO authenticated USING (event_type <> 'app_feedback' OR (user_id = (select auth.uid()) AND (select public.has_role((select auth.uid()),'super_admin'))));
CREATE POLICY app_feedback_notification_insert ON public.notifications AS RESTRICTIVE FOR INSERT TO authenticated WITH CHECK (event_type <> 'app_feedback');
CREATE POLICY app_feedback_notification_update ON public.notifications AS RESTRICTIVE FOR UPDATE TO authenticated USING (event_type <> 'app_feedback') WITH CHECK (event_type <> 'app_feedback');
CREATE POLICY app_feedback_notification_delete ON public.notifications AS RESTRICTIVE FOR DELETE TO authenticated USING (event_type <> 'app_feedback');