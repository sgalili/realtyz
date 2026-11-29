DO $$ DECLARE definition text; BEGIN
 SELECT pg_get_functiondef('public.accept_invited_broker_demo(uuid,text,text,text,text)'::regprocedure) INTO definition;
 definition:=replace(definition,'IF _reply_to IS NOT NULL AND _reply_to<>j.voice_message_id THEN RETURN false; END IF;','IF _reply_to IS NOT NULL AND _reply_to<>j.voice_message_id AND NOT EXISTS(SELECT 1 FROM public.broker_outreach_events WHERE broker_id=_broker AND workspace_owner_id=_broker AND kind=''login_link_accepted'' AND detail->>''message_id''=_reply_to AND detail->>''voice_message_id''=j.voice_message_id) THEN RETURN false; END IF;');
 EXECUTE definition;
END $$;
CREATE OR REPLACE FUNCTION public.reconcile_broker_voice_statuses() RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE evt record; st jsonb; j public.broker_outreach_journeys; state text; old_rank integer; new_rank integer; n integer:=0;
BEGIN
 FOR evt IN SELECT i.* FROM public.rita_whatsapp_status_inbox i WHERE EXISTS(SELECT 1 FROM jsonb_path_query(i.payload,'$.entry[*].changes[*].value.statuses[*]') s JOIN public.broker_outreach_journeys b ON b.voice_message_id=s->>'id' WHERE NOT EXISTS(SELECT 1 FROM public.broker_outreach_events e WHERE e.event_key='voice-status:'||i.delivery_id||':'||(s->>'id')||':'||(s->>'status'))) ORDER BY i.received_at LIMIT 50 FOR UPDATE SKIP LOCKED LOOP
  FOR st IN SELECT * FROM jsonb_path_query(evt.payload,'$.entry[*].changes[*].value.statuses[*]') LOOP
   SELECT * INTO j FROM public.broker_outreach_journeys WHERE voice_message_id=st->>'id' FOR UPDATE;
   IF NOT FOUND THEN CONTINUE; END IF;
   state:=st->>'status';
   IF state NOT IN ('sent','delivered','read','failed') THEN CONTINUE; END IF;
   INSERT INTO public.broker_outreach_events(broker_id,workspace_owner_id,event_key,kind,detail) VALUES(j.broker_id,j.broker_id,'voice-status:'||evt.delivery_id||':'||(st->>'id')||':'||state,'voice_status',jsonb_build_object('message_id',st->>'id','status',state,'provider_timestamp',st->>'timestamp','errors',st->'errors')) ON CONFLICT(event_key) DO NOTHING;
   old_rank:=CASE j.voice_status WHEN 'read' THEN 4 WHEN 'delivered' THEN 3 WHEN 'failed' THEN 2 WHEN 'sent' THEN 1 ELSE 0 END;
   new_rank:=CASE state WHEN 'read' THEN 4 WHEN 'delivered' THEN 3 WHEN 'failed' THEN 2 WHEN 'sent' THEN 1 ELSE 0 END;
   UPDATE public.broker_outreach_journeys SET voice_status=CASE WHEN new_rank>=old_rank THEN state ELSE voice_status END,last_error=CASE WHEN state='failed' THEN left((st->'errors')::text,2000) ELSE last_error END WHERE broker_id=j.broker_id;
   n:=n+1;
  END LOOP;
 END LOOP;
 RETURN n;
END $$;
REVOKE ALL ON FUNCTION public.reconcile_broker_voice_statuses() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.reconcile_broker_voice_statuses() TO service_role;
CREATE OR REPLACE FUNCTION public.record_rita_whatsapp_status(_delivery_id text,_payload jsonb) RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE n integer;
BEGIN
 IF length(_delivery_id)<1 OR length(_delivery_id)>200 OR jsonb_typeof(_payload)<>'object' THEN RAISE EXCEPTION 'Invalid delivery'; END IF;
 INSERT INTO public.rita_whatsapp_status_inbox(delivery_id,payload) VALUES (_delivery_id,_payload) ON CONFLICT DO NOTHING;
 n:=public.reconcile_broker_voice_statuses();
 RETURN n+public.reconcile_rita_whatsapp_statuses();
END $$;
REVOKE ALL ON FUNCTION public.record_rita_whatsapp_status(text,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.record_rita_whatsapp_status(text,jsonb) TO service_role;