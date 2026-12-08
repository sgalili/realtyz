CREATE TABLE public.wa_monitor_conversations (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), workspace_owner_id uuid NOT NULL, finding_id uuid NOT NULL REFERENCES public.wa_group_monitor_findings(id), instance_id text NOT NULL, sender_chat_id text NOT NULL, mode text NOT NULL DEFAULT 'copilot' CHECK(mode IN ('manual','copilot','autopilot')), consent_by uuid NOT NULL, consent_at timestamptz NOT NULL DEFAULT now(), status text NOT NULL DEFAULT 'preparing' CHECK(status IN ('preparing','active','closed')), closed_at timestamptz, last_error text, created_at timestamptz NOT NULL DEFAULT now());
GRANT SELECT ON public.wa_monitor_conversations TO authenticated;
GRANT ALL ON public.wa_monitor_conversations TO service_role;
ALTER TABLE public.wa_monitor_conversations ENABLE ROW LEVEL SECURITY;
CREATE POLICY wa_monitor_conversations_read ON public.wa_monitor_conversations FOR SELECT TO authenticated USING(public.ws_current_access(workspace_owner_id));
CREATE UNIQUE INDEX wa_monitor_one_active_chat ON public.wa_monitor_conversations(workspace_owner_id,sender_chat_id) WHERE status IN ('preparing','active');
CREATE TABLE public.wa_monitor_conversation_turns (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), workspace_owner_id uuid NOT NULL, conversation_id uuid NOT NULL REFERENCES public.wa_monitor_conversations(id) ON DELETE CASCADE, external_id text NOT NULL, content text NOT NULL, reply text, status text NOT NULL DEFAULT 'received' CHECK(status IN ('received','draft','sending','sent','failed','uncertain','closed')), provider_id text, created_at timestamptz NOT NULL DEFAULT now(), UNIQUE(conversation_id,external_id));
GRANT SELECT ON public.wa_monitor_conversation_turns TO authenticated;
GRANT ALL ON public.wa_monitor_conversation_turns TO service_role;
ALTER TABLE public.wa_monitor_conversation_turns ENABLE ROW LEVEL SECURITY;
CREATE POLICY wa_monitor_turns_read ON public.wa_monitor_conversation_turns FOR SELECT TO authenticated USING(public.ws_current_access(workspace_owner_id));
CREATE FUNCTION public.guard_wa_monitor_turn() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
 IF NEW.status='sending' AND (EXISTS(SELECT 1 FROM public.monitoring_activity_controls WHERE workspace_owner_id=NEW.workspace_owner_id AND paused) OR NOT EXISTS(SELECT 1 FROM public.wa_monitor_conversations WHERE id=NEW.conversation_id AND workspace_owner_id=NEW.workspace_owner_id AND status='active')) THEN RAISE EXCEPTION 'הפעילות מושהית או שהשיחה הסתיימה'; END IF;
 RETURN NEW;
END; $$;
REVOKE ALL ON FUNCTION public.guard_wa_monitor_turn() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER guard_wa_monitor_turn_send BEFORE INSERT OR UPDATE OF status ON public.wa_monitor_conversation_turns FOR EACH ROW EXECUTE FUNCTION public.guard_wa_monitor_turn();