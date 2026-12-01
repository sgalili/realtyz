ALTER TABLE public.platform_system_settings ADD COLUMN broker_nonresponse_template_name text CHECK(broker_nonresponse_template_name IS NULL OR broker_nonresponse_template_name ~ '^[a-z0-9_]{1,512}$');
CREATE TABLE public.broker_outreach_recovery_jobs (
 job_key text PRIMARY KEY, kind text NOT NULL CHECK(kind IN ('post_call','nonresponse_24h')),
 workspace_owner_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
 context_id uuid REFERENCES public.rita_call_contexts(id) ON DELETE CASCADE,
 source_message_id text, phone text, sender_owner_id uuid,
 status text NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','processing','accepted','cancelled','blocked_template','needs_review')),
 due_at timestamptz NOT NULL, invitation_at timestamptz, response_received_at timestamptz,
 attempts integer NOT NULL DEFAULT 0, provider_message_id text, last_error text,
 created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT ALL ON public.broker_outreach_recovery_jobs TO service_role;
REVOKE ALL ON public.broker_outreach_recovery_jobs FROM anon,authenticated;
ALTER TABLE public.broker_outreach_recovery_jobs ENABLE ROW LEVEL SECURITY;
CREATE INDEX broker_outreach_recovery_due ON public.broker_outreach_recovery_jobs(due_at) WHERE status='pending';
CREATE INDEX broker_outreach_recovery_phone ON public.broker_outreach_recovery_jobs(phone) WHERE kind='nonresponse_24h' AND response_received_at IS NULL;
CREATE OR REPLACE FUNCTION public.broker_nonresponse_job_eligible(_key text) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
 SELECT EXISTS(SELECT 1 FROM public.broker_outreach_recovery_jobs r JOIN public.admin_broker_onboarding o ON o.user_id=r.workspace_owner_id JOIN public.broker_whatsapp_contacts c ON c.broker_id=o.user_id AND c.workspace_owner_id=o.user_id AND c.whatsapp_phone=r.phone WHERE r.job_key=_key AND r.kind='nonresponse_24h' AND r.response_received_at IS NULL AND o.first_login_at IS NULL AND o.invitation_message_id=r.source_message_id AND o.invited_at=r.invitation_at AND EXISTS(SELECT 1 FROM public.platform_system_settings WHERE id=true AND platform_mode='brokers_only') AND (SELECT count(*) FROM public.broker_whatsapp_contacts WHERE whatsapp_phone=r.phone)=1 AND NOT EXISTS(SELECT 1 FROM auth.users WHERE id=o.user_id AND last_sign_in_at IS NOT NULL) AND NOT EXISTS(SELECT 1 FROM public.user_roles WHERE user_id=o.user_id AND role::text IN ('super_admin','developer','marketing_company','affiliate','property_owner','property_seeker')) AND NOT EXISTS(SELECT 1 FROM public.demo_view_accounts WHERE user_id=o.user_id) AND NOT EXISTS(SELECT 1 FROM public.broker_outreach_journeys j WHERE j.broker_id=o.user_id AND (j.interested_at IS NOT NULL OR j.opted_out_at IS NOT NULL OR NOT j.enabled)) AND NOT EXISTS(SELECT 1 FROM public.visitor_whatsapp_messages v WHERE v.phone=r.phone AND v.created_at>=r.invitation_at) AND NOT EXISTS(SELECT 1 FROM public.broker_outreach_events e WHERE e.broker_id=o.user_id AND e.created_at>=r.invitation_at AND e.kind IN ('positive_reply','opt_out','initial_reply_accepted','voice_requested','voice_declined','signed_in_ack_sent','reply_handoff_failed','reply_fallback_sent','invited_demo_consent')));
$$;
REVOKE ALL ON FUNCTION public.broker_nonresponse_job_eligible(text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.broker_nonresponse_job_eligible(text) TO service_role;
CREATE OR REPLACE FUNCTION public.enqueue_broker_nonresponse_reminder() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE saved_phone text;
BEGIN
 IF NEW.invitation_message_id IS NULL OR NEW.invited_at IS NULL OR NEW.first_login_at IS NOT NULL OR (TG_OP='UPDATE' AND NEW.invitation_message_id IS NOT DISTINCT FROM OLD.invitation_message_id) THEN RETURN NEW; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.platform_system_settings WHERE id=true AND platform_mode='brokers_only') OR NOT EXISTS(SELECT 1 FROM public.user_roles WHERE user_id=NEW.created_by AND role='super_admin') OR NOT EXISTS(SELECT 1 FROM public.broker_invitation_sends WHERE broker_id=NEW.user_id AND message_id=NEW.invitation_message_id AND status='accepted') THEN RETURN NEW; END IF;
 SELECT whatsapp_phone INTO saved_phone FROM public.broker_whatsapp_contacts WHERE broker_id=NEW.user_id AND workspace_owner_id=NEW.user_id LIMIT 1;
 IF saved_phone IS NULL OR saved_phone !~ '^9725[0-9]{8}$' THEN RETURN NEW; END IF;
 INSERT INTO public.broker_outreach_recovery_jobs(job_key,kind,workspace_owner_id,source_message_id,phone,sender_owner_id,due_at,invitation_at) VALUES('nonresponse:'||NEW.user_id::text||':'||NEW.invitation_message_id,'nonresponse_24h',NEW.user_id,NEW.invitation_message_id,saved_phone,NEW.created_by,NEW.invited_at+interval '24 hours',NEW.invited_at) ON CONFLICT DO NOTHING;
 RETURN NEW;
END $$;
CREATE TRIGGER broker_nonresponse_on_invitation AFTER INSERT OR UPDATE OF invitation_message_id,invited_at ON public.admin_broker_onboarding FOR EACH ROW EXECUTE FUNCTION public.enqueue_broker_nonresponse_reminder();
CREATE OR REPLACE FUNCTION public.note_broker_outreach_inbound(_phone text,_message text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
 IF auth.role() IS DISTINCT FROM 'service_role' THEN RAISE EXCEPTION 'forbidden' USING ERRCODE='42501'; END IF;
 IF _phone !~ '^9725[0-9]{8}$' OR length(_message) NOT BETWEEN 1 AND 300 THEN RETURN; END IF;
 UPDATE public.broker_outreach_recovery_jobs SET response_received_at=COALESCE(response_received_at,now()),status=CASE WHEN status IN ('pending','processing','blocked_template') THEN 'cancelled' ELSE status END,updated_at=now() WHERE kind='nonresponse_24h' AND phone=_phone AND invitation_at<=now() AND response_received_at IS NULL;
END $$;
REVOKE ALL ON FUNCTION public.note_broker_outreach_inbound(text,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.note_broker_outreach_inbound(text,text) TO service_role;
CREATE OR REPLACE FUNCTION public.enqueue_broker_post_call_recovery() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
 IF NEW.workspace_owner_id IS NULL OR NEW.conversation_id IS NULL OR NEW.dynamic_variables->>'call_role'<>'broker_invite' THEN RETURN NEW; END IF;
 INSERT INTO public.broker_outreach_recovery_jobs(job_key,kind,workspace_owner_id,context_id,due_at) VALUES('post-call:'||NEW.id::text,'post_call',NEW.workspace_owner_id,NEW.id,NEW.created_at+interval '3 minutes') ON CONFLICT DO NOTHING;
 RETURN NEW;
END $$;
CREATE TRIGGER broker_post_call_recovery AFTER INSERT OR UPDATE OF conversation_id,status ON public.rita_call_contexts FOR EACH ROW EXECUTE FUNCTION public.enqueue_broker_post_call_recovery();
CREATE OR REPLACE FUNCTION public.claim_broker_outreach_recovery_jobs(_limit integer DEFAULT 2) RETURNS SETOF public.broker_outreach_recovery_jobs LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE r public.broker_outreach_recovery_jobs;
BEGIN
 IF auth.role() IS DISTINCT FROM 'service_role' THEN RAISE EXCEPTION 'forbidden' USING ERRCODE='42501'; END IF;
 FOR r IN SELECT * FROM public.broker_outreach_recovery_jobs WHERE status='pending' AND due_at<=now() ORDER BY due_at LIMIT least(5,greatest(1,_limit)) FOR UPDATE SKIP LOCKED LOOP
  IF r.kind='nonresponse_24h' AND NOT public.broker_nonresponse_job_eligible(r.job_key) THEN UPDATE public.broker_outreach_recovery_jobs SET status='cancelled',updated_at=now() WHERE job_key=r.job_key; CONTINUE; END IF;
  UPDATE public.broker_outreach_recovery_jobs SET status='processing',attempts=attempts+1,updated_at=now() WHERE job_key=r.job_key RETURNING * INTO r;
  RETURN NEXT r;
 END LOOP;
END $$;
REVOKE ALL ON FUNCTION public.claim_broker_outreach_recovery_jobs(integer) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.claim_broker_outreach_recovery_jobs(integer) TO service_role;