ALTER TABLE public.wa_group_monitor_rules ADD COLUMN instance_id text NOT NULL DEFAULT '';
ALTER TABLE public.wa_group_monitor_findings ADD COLUMN instance_id text NOT NULL DEFAULT '';
UPDATE public.wa_group_monitor_rules r SET instance_id=w.green_api_instance_id FROM public.workspace_whatsapp_settings w WHERE w.workspace_owner_id=r.workspace_owner_id AND r.instance_id='' AND w.green_api_instance_id IS NOT NULL;
UPDATE public.wa_group_monitor_findings f SET instance_id=w.green_api_instance_id FROM public.workspace_whatsapp_settings w WHERE w.workspace_owner_id=f.workspace_owner_id AND f.instance_id='' AND w.green_api_instance_id IS NOT NULL;
ALTER TABLE public.wa_group_monitor_findings DROP CONSTRAINT wa_group_monitor_findings_workspace_owner_id_message_id_key;
CREATE UNIQUE INDEX wa_group_monitor_findings_account_message_unique ON public.wa_group_monitor_findings(workspace_owner_id,instance_id,message_id);
CREATE INDEX wa_group_monitor_rules_account_idx ON public.wa_group_monitor_rules(workspace_owner_id,instance_id);
DROP INDEX public.wa_monitor_one_active_chat;
CREATE UNIQUE INDEX wa_monitor_one_active_chat ON public.wa_monitor_conversations(workspace_owner_id,instance_id,sender_chat_id) WHERE status IN('preparing','active');
CREATE INDEX personal_whatsapp_accounts_user_id_idx ON public.personal_whatsapp_accounts(user_id,created_at);
CREATE OR REPLACE FUNCTION public.guard_wa_monitor_conversation_identity()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $function$
BEGIN
 IF NOT EXISTS(SELECT 1 FROM public.wa_group_monitor_findings WHERE id=NEW.finding_id AND workspace_owner_id=NEW.workspace_owner_id AND sender_chat_id=NEW.sender_chat_id AND instance_id=NEW.instance_id) THEN RAISE EXCEPTION 'שיחה אינה תואמת לממצא ולחשבון המאושרים'; END IF;
 RETURN NEW;
END $function$;