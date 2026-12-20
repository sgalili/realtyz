-- A broker who answered a plain "no" (or a removal word) gets no more automatic reminders.
CREATE OR REPLACE FUNCTION public.mark_broker_declined_reply(_broker uuid, _message text, _text text)
RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $$
BEGIN
  IF auth.role() IS DISTINCT FROM 'service_role' THEN RAISE EXCEPTION 'forbidden' USING ERRCODE='42501'; END IF;
  INSERT INTO public.broker_outreach_events(broker_id,workspace_owner_id,event_key,kind,detail)
  VALUES(_broker,_broker,'decline:'||coalesce(_message,gen_random_uuid()::text),'opt_out',jsonb_build_object('text',left(coalesce(_text,''),500),'reason','declined_reply','inbound_message_id',_message))
  ON CONFLICT DO NOTHING;
  UPDATE public.broker_outreach_journeys
     SET opted_out_at=coalesce(opted_out_at,now()), enabled=false, cancel_requested_at=coalesce(cancel_requested_at,now())
   WHERE broker_id=_broker;
  UPDATE public.import_invitation_followups SET status='cancelled' WHERE user_id=_broker AND status IN ('scheduled','pending');
  UPDATE public.rita_scheduled_invites SET status='cancelled', result=jsonb_build_object('reason','declined_reply') WHERE user_id=_broker AND status='pending';
  INSERT INTO public.audit_logs(actor_id,action,target_table,target_id,details)
  VALUES(NULL,'broker_declined_reply','profiles',_broker::text,jsonb_build_object('text',left(coalesce(_text,''),200),'message_id',_message));
  RETURN true;
END $$;
REVOKE ALL ON FUNCTION public.mark_broker_declined_reply(uuid,text,text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.mark_broker_declined_reply(uuid,text,text) TO service_role;

-- Backfill: brokers whose latest WhatsApp message to Rita was a plain "no".
DO $$
DECLARE r record; _n int := 0;
BEGIN
  FOR r IN
    SELECT DISTINCT ON (s.user_id) s.user_id, m.content, m.id
      FROM public.rita_live_messages m
      JOIN public.rita_live_sessions s ON s.id=m.session_id AND s.channel='whatsapp'
     WHERE m.role='user' AND s.user_id IS NOT NULL
     ORDER BY s.user_id, m.created_at DESC
  LOOP
    IF length(btrim(regexp_replace(coalesce(r.content,''),'[.,!?[:space:]]+',' ','g'))) <= 30
       AND btrim(regexp_replace(coalesce(r.content,''),'[.,!?[:space:]]+',' ','g')) ~* '^(לא|לא תודה|תודה לא|לא צריך|לא צריכה|לא רוצה|אין צורך|לא מעוניין|לא מעוניינת|לא מעוניין כרגע|לא מעוניינת כרגע|לא רלוונטי|לא רלוונטי לי|לא בשבילי|הסרה|הסר|להסרה|הסירו אותי|תסירו אותי|הסר אותי|תפסיקו|stop|no|no thanks)$'
       AND NOT EXISTS(SELECT 1 FROM public.broker_outreach_events e WHERE e.broker_id=r.user_id AND e.kind='opt_out')
       AND NOT EXISTS(SELECT 1 FROM auth.users u WHERE u.id=r.user_id AND u.last_sign_in_at IS NOT NULL)
    THEN
      INSERT INTO public.broker_outreach_events(broker_id,workspace_owner_id,event_key,kind,detail)
      VALUES(r.user_id,r.user_id,'decline:backfill:'||r.id::text,'opt_out',jsonb_build_object('text',left(r.content,500),'reason','declined_reply','backfill',true))
      ON CONFLICT DO NOTHING;
      UPDATE public.broker_outreach_journeys SET opted_out_at=coalesce(opted_out_at,now()), enabled=false, cancel_requested_at=coalesce(cancel_requested_at,now()) WHERE broker_id=r.user_id;
      UPDATE public.import_invitation_followups SET status='cancelled' WHERE user_id=r.user_id AND status IN ('scheduled','pending');
      UPDATE public.rita_scheduled_invites SET status='cancelled', result=jsonb_build_object('reason','declined_reply') WHERE user_id=r.user_id AND status='pending';
      _n := _n + 1;
    END IF;
  END LOOP;
  INSERT INTO public.audit_logs(actor_id,action,target_table,target_id,details)
  VALUES(NULL,'broker_declined_backfill','broker_outreach_events',NULL,jsonb_build_object('marked',_n));
END $$;

INSERT INTO public.deploy_migrations_applied(name) VALUES ('20261220270000_broker_decline_stops_reminders') ON CONFLICT DO NOTHING;
