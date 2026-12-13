-- Personal WhatsApp contact campaigns (wa_kind 'contact', added in 0385) were rejected by the queue guard,
-- which still allowed only 'group' and 'status' and raised 'Invalid personal WhatsApp job'.
CREATE OR REPLACE FUNCTION public.guard_personal_wa_queue() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$ BEGIN
 IF (TG_OP<>'INSERT' AND OLD.wa_instance_id IS NOT NULL) OR (TG_OP<>'DELETE' AND NEW.wa_instance_id IS NOT NULL) THEN
 IF coalesce(auth.role(),'')<>'service_role' THEN RAISE EXCEPTION 'Personal WhatsApp jobs are server controlled'; END IF; END IF;
 IF TG_OP='DELETE' THEN RETURN OLD; END IF;
 IF NEW.wa_instance_id IS NOT NULL AND (NEW.activity_type<>'outreach' OR NEW.wa_risk_acknowledged_at IS NULL OR NEW.payload->>'wa_kind' IS NULL OR NEW.payload->>'wa_kind' NOT IN ('group','status','contact')) THEN RAISE EXCEPTION 'Invalid personal WhatsApp job'; END IF; RETURN NEW; END $$;
