DO $$ DECLARE definition text; BEGIN
 SELECT pg_get_functiondef('public.prepare_invited_broker_reply(text,text)'::regprocedure) INTO definition;
 IF position('ON CONFLICT(broker_id) DO NOTHING' in definition)=0 THEN RAISE EXCEPTION 'Unexpected invitation handoff definition'; END IF;
 definition:=replace(definition,'ON CONFLICT(broker_id) DO NOTHING','ON CONFLICT(broker_id) DO UPDATE SET outreach_channel=''whatsapp'',outreach_message_id=EXCLUDED.outreach_message_id WHERE broker_outreach_journeys.enabled AND broker_outreach_journeys.opted_out_at IS NULL AND broker_outreach_journeys.voice_status=''not_requested'' AND broker_outreach_journeys.outreach_channel=''email''');
 EXECUTE definition;
END $$;