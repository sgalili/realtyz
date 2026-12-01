ALTER TABLE public.rita_live_sessions ADD COLUMN IF NOT EXISTS channel text NOT NULL DEFAULT 'sidebar';
ALTER TABLE public.rita_live_sessions ADD COLUMN IF NOT EXISTS phone text;
ALTER TABLE public.rita_live_messages ADD COLUMN IF NOT EXISTS external_id text;
ALTER TABLE public.rita_live_messages ADD COLUMN IF NOT EXISTS kind text;
CREATE UNIQUE INDEX IF NOT EXISTS rita_live_messages_external_uidx ON public.rita_live_messages(external_id) WHERE external_id IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS rita_live_sessions_wa_user_uidx ON public.rita_live_sessions(user_id) WHERE channel='whatsapp';

CREATE OR REPLACE FUNCTION public.record_rita_whatsapp_message(_phone text,_role text,_content text,_external_id text,_kind text DEFAULT NULL,_user uuid DEFAULT NULL)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE p text := regexp_replace(COALESCE(_phone,''),'\D','','g'); uid uuid := _user; sid uuid; now_ts timestamptz := now(); ins int;
BEGIN
 IF auth.role() IS DISTINCT FROM 'service_role' THEN RAISE EXCEPTION 'forbidden' USING ERRCODE='42501'; END IF;
 IF _role NOT IN ('user','assistant') OR length(trim(COALESCE(_content,'')))=0 OR length(p)<9 THEN RETURN NULL; END IF;
 IF uid IS NULL THEN
  -- Exact saved personal WhatsApp of one invited broker with an outreach journey.
  SELECT CASE WHEN count(DISTINCT c.broker_id)=1 THEN min(c.broker_id::text)::uuid END INTO uid
  FROM public.broker_whatsapp_contacts c JOIN public.broker_outreach_journeys j ON j.broker_id=c.broker_id
  WHERE c.whatsapp_phone=p;
 END IF;
 IF uid IS NULL THEN
  -- Super Admin rehearsal: a recent armed run on an account with this phone.
  SELECT r.user_id INTO uid FROM public.invite_simulation_runs r JOIN public.profiles pr ON pr.id=r.user_id
  WHERE regexp_replace(COALESCE(pr.phone,''),'\D','','g')=p AND r.armed_at>now_ts-interval '1 day'
  ORDER BY r.armed_at DESC LIMIT 1;
 END IF;
 IF uid IS NULL THEN RETURN NULL; END IF;
 INSERT INTO public.rita_live_sessions(user_id,channel,phone) VALUES(uid,'whatsapp',p)
 ON CONFLICT (user_id) WHERE channel='whatsapp' DO UPDATE SET phone=EXCLUDED.phone RETURNING id INTO sid;
 INSERT INTO public.rita_live_messages(session_id,role,content,created_at,external_id,kind)
 VALUES(sid,_role,left(_content,4000),now_ts,NULLIF(_external_id,''),_kind) ON CONFLICT (external_id) WHERE external_id IS NOT NULL DO NOTHING;
 GET DIAGNOSTICS ins = ROW_COUNT;
 IF ins>0 THEN UPDATE public.rita_live_sessions SET last_message=left(_content,300),last_role=_role,last_message_at=now_ts WHERE id=sid; END IF;
 RETURN sid;
END $$;
REVOKE ALL ON FUNCTION public.record_rita_whatsapp_message(text,text,text,text,text,uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.record_rita_whatsapp_message(text,text,text,text,text,uuid) TO service_role;