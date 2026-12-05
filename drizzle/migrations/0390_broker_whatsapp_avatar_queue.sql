CREATE TABLE public.broker_whatsapp_avatar_jobs (
 broker_id uuid PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
 whatsapp_phone text NOT NULL CHECK (whatsapp_phone ~ '^9725[0-9]{8}$'),
 status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','processing','saved','none','failed','skipped')),
 attempts integer NOT NULL DEFAULT 0,
 next_attempt_at timestamptz NOT NULL DEFAULT now(),
 lease_token uuid,
 lease_until timestamptz,
 updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT ALL ON public.broker_whatsapp_avatar_jobs TO service_role;
ALTER TABLE public.broker_whatsapp_avatar_jobs ENABLE ROW LEVEL SECURITY;
CREATE INDEX broker_whatsapp_avatar_jobs_ready ON public.broker_whatsapp_avatar_jobs(next_attempt_at) WHERE status IN ('pending','failed','processing');
CREATE OR REPLACE FUNCTION public.queue_broker_whatsapp_avatar() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
 IF NEW.whatsapp_phone ~ '^9725[0-9]{8}$' AND (TG_OP='INSERT' OR NEW.whatsapp_phone IS DISTINCT FROM OLD.whatsapp_phone)
 AND EXISTS(SELECT 1 FROM public.profiles p WHERE p.id=NEW.broker_id AND nullif(trim(p.avatar_url),'') IS NULL)
 AND NOT EXISTS(SELECT 1 FROM public.broker_whatsapp_shared_numbers s WHERE s.whatsapp_phone=NEW.whatsapp_phone) THEN
  INSERT INTO public.broker_whatsapp_avatar_jobs(broker_id,whatsapp_phone) VALUES(NEW.broker_id,NEW.whatsapp_phone)
  ON CONFLICT(broker_id) DO UPDATE SET whatsapp_phone=EXCLUDED.whatsapp_phone,status='pending',attempts=0,next_attempt_at=now(),lease_token=NULL,lease_until=NULL,updated_at=now();
 END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.queue_broker_whatsapp_avatar() FROM public,anon,authenticated;
CREATE TRIGGER broker_whatsapp_avatar_on_discovery AFTER INSERT OR UPDATE OF whatsapp_phone ON public.broker_whatsapp_contacts FOR EACH ROW EXECUTE FUNCTION public.queue_broker_whatsapp_avatar();
CREATE OR REPLACE FUNCTION public.enqueue_waiting_broker_avatars() RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE n integer;
BEGIN
 IF auth.role() IS DISTINCT FROM 'service_role' THEN RAISE EXCEPTION 'forbidden' USING ERRCODE='42501'; END IF;
 INSERT INTO public.broker_whatsapp_avatar_jobs(broker_id,whatsapp_phone)
 SELECT c.broker_id,c.whatsapp_phone FROM public.broker_whatsapp_contacts c JOIN public.profiles p ON p.id=c.broker_id
 JOIN public.admin_broker_onboarding o ON o.user_id=c.broker_id
 WHERE c.broker_id IN(SELECT public.pending_import_account_ids())
 AND o.email_invited_at IS NULL AND o.invitation_message_id IS NULL
 AND c.whatsapp_phone ~ '^9725[0-9]{8}$' AND nullif(trim(p.avatar_url),'') IS NULL
 AND NOT EXISTS(SELECT 1 FROM public.broker_whatsapp_shared_numbers s WHERE s.whatsapp_phone=c.whatsapp_phone)
 ON CONFLICT(broker_id) DO NOTHING;
 GET DIAGNOSTICS n=ROW_COUNT; RETURN n;
END $$;
REVOKE ALL ON FUNCTION public.enqueue_waiting_broker_avatars() FROM public,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.enqueue_waiting_broker_avatars() TO service_role;
CREATE OR REPLACE FUNCTION public.claim_broker_whatsapp_avatar(_broker uuid DEFAULT NULL) RETURNS SETOF public.broker_whatsapp_avatar_jobs LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
 IF auth.role() IS DISTINCT FROM 'service_role' THEN RAISE EXCEPTION 'forbidden' USING ERRCODE='42501'; END IF;
 RETURN QUERY WITH candidate AS (
 SELECT j.broker_id FROM public.broker_whatsapp_avatar_jobs j WHERE (_broker IS NULL OR j.broker_id=_broker)
 AND ((j.status IN('pending','failed') AND j.next_attempt_at<=now()) OR (j.status='processing' AND j.lease_until<now()))
 ORDER BY j.next_attempt_at,j.broker_id FOR UPDATE SKIP LOCKED LIMIT 1
 ) UPDATE public.broker_whatsapp_avatar_jobs j SET status='processing',attempts=j.attempts+1,lease_token=gen_random_uuid(),lease_until=now()+interval '2 minutes',updated_at=now()
 FROM candidate c WHERE j.broker_id=c.broker_id RETURNING j.*;
END $$;
REVOKE ALL ON FUNCTION public.claim_broker_whatsapp_avatar(uuid) FROM public,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.claim_broker_whatsapp_avatar(uuid) TO service_role;
CREATE OR REPLACE FUNCTION public.finish_broker_whatsapp_avatar(_broker uuid,_token uuid,_phone text,_outcome text,_url text DEFAULT NULL) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE j public.broker_whatsapp_avatar_jobs; outcome text;
BEGIN
 IF auth.role() IS DISTINCT FROM 'service_role' THEN RAISE EXCEPTION 'forbidden' USING ERRCODE='42501'; END IF;
 IF _outcome NOT IN('saved','none','failed','skipped') THEN RAISE EXCEPTION 'invalid_outcome'; END IF;
 SELECT * INTO j FROM public.broker_whatsapp_avatar_jobs WHERE broker_id=_broker AND lease_token=_token AND whatsapp_phone=_phone AND status='processing' FOR UPDATE;
 IF NOT FOUND THEN RETURN false; END IF;
 PERFORM 1 FROM public.broker_whatsapp_contacts WHERE broker_id=_broker AND whatsapp_phone=_phone FOR UPDATE;
 outcome:=_outcome;
 IF NOT FOUND OR EXISTS(SELECT 1 FROM public.broker_whatsapp_shared_numbers WHERE whatsapp_phone=_phone) THEN outcome:='skipped'; END IF;
 IF outcome='saved' THEN
  IF _url IS NULL OR _url !~ '^https://' THEN RAISE EXCEPTION 'invalid_photo'; END IF;
  UPDATE public.profiles SET avatar_url=_url WHERE id=_broker AND nullif(trim(avatar_url),'') IS NULL;
  IF NOT FOUND THEN outcome:='skipped'; END IF;
 END IF;
 UPDATE public.broker_whatsapp_avatar_jobs SET status=outcome,lease_token=NULL,lease_until=NULL,
 next_attempt_at=now()+CASE WHEN j.attempts<3 THEN interval '5 minutes' ELSE interval '6 hours' END,updated_at=now() WHERE broker_id=_broker;
 RETURN true;
END $$;
REVOKE ALL ON FUNCTION public.finish_broker_whatsapp_avatar(uuid,uuid,text,text,text) FROM public,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.finish_broker_whatsapp_avatar(uuid,uuid,text,text,text) TO service_role;