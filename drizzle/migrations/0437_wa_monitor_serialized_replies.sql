CREATE UNIQUE INDEX wa_monitor_single_inflight ON public.wa_monitor_conversation_turns(conversation_id) WHERE status IN ('sending','uncertain');
CREATE FUNCTION public.guard_wa_monitor_conversation_identity() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
 IF NOT EXISTS(SELECT 1 FROM public.wa_group_monitor_findings WHERE id=NEW.finding_id AND workspace_owner_id=NEW.workspace_owner_id AND sender_chat_id=NEW.sender_chat_id) THEN RAISE EXCEPTION 'שיחה אינה תואמת לממצא המאושר'; END IF;
 RETURN NEW;
END; $$;
REVOKE ALL ON FUNCTION public.guard_wa_monitor_conversation_identity() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER guard_wa_monitor_conversation_identity BEFORE INSERT OR UPDATE OF workspace_owner_id,finding_id,sender_chat_id ON public.wa_monitor_conversations FOR EACH ROW EXECUTE FUNCTION public.guard_wa_monitor_conversation_identity();