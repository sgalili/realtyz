ALTER TABLE public.rita_live_messages ADD COLUMN IF NOT EXISTS channel text;

CREATE OR REPLACE FUNCTION public.record_rita_outreach_message(_user uuid,_channel text,_role text,_content text,_external_id text,_kind text DEFAULT NULL,_phone text DEFAULT NULL,_at timestamptz DEFAULT NULL)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE sid uuid; ts timestamptz := COALESCE(_at, now()); ins int; p text := NULLIF(regexp_replace(COALESCE(_phone,''),'\D','','g'),'');
BEGIN
 IF auth.role() IS DISTINCT FROM 'service_role' AND current_user NOT IN ('postgres','supabase_admin') THEN RAISE EXCEPTION 'forbidden' USING ERRCODE='42501'; END IF;
 IF _user IS NULL OR _role NOT IN ('user','assistant') OR _channel NOT IN ('whatsapp','email','call') OR length(trim(COALESCE(_content,'')))=0 THEN RETURN NULL; END IF;
 IF NOT EXISTS (SELECT 1 FROM public.profiles WHERE id=_user) THEN RETURN NULL; END IF;
 INSERT INTO public.rita_live_sessions(user_id,channel,phone,last_message_at) VALUES(_user,'whatsapp',p,ts)
 ON CONFLICT (user_id) WHERE channel='whatsapp' DO UPDATE SET phone=COALESCE(EXCLUDED.phone, rita_live_sessions.phone) RETURNING id INTO sid;
 INSERT INTO public.rita_live_messages(session_id,role,content,created_at,external_id,kind,channel)
 VALUES(sid,_role,left(_content,4000),ts,NULLIF(_external_id,''),_kind,_channel) ON CONFLICT (external_id) WHERE external_id IS NOT NULL DO NOTHING;
 GET DIAGNOSTICS ins = ROW_COUNT;
 IF ins>0 THEN UPDATE public.rita_live_sessions SET last_message=left(_content,300),last_role=_role,last_message_at=GREATEST(last_message_at,ts) WHERE id=sid; END IF;
 RETURN sid;
END $$;
REVOKE ALL ON FUNCTION public.record_rita_outreach_message(uuid,text,text,text,text,text,text,timestamptz) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.record_rita_outreach_message(uuid,text,text,text,text,text,text,timestamptz) TO service_role;

UPDATE public.rita_live_messages m SET channel='whatsapp' FROM public.rita_live_sessions s WHERE s.id=m.session_id AND s.channel='whatsapp' AND m.channel IS NULL;

SELECT public.record_rita_outreach_message(e.broker_id,'email','assistant','✉️ '||COALESCE(e.subject,'הזמנה במייל')||E'\n\n'||COALESCE(e.body_text,''),'email:'||e.id::text,'invitation',NULL,e.created_at)
FROM public.broker_invitation_emails e ORDER BY e.created_at;