CREATE OR REPLACE FUNCTION public.schedule_import_invitation_followup(_user uuid, _due timestamp with time zone, _message text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  INSERT INTO public.import_invitation_followups(user_id,channel,due_at,message,status)
  VALUES (_user,'whatsapp',_due,_message,'scheduled')
  ON CONFLICT(user_id) DO UPDATE SET channel='whatsapp',due_at=EXCLUDED.due_at,message=EXCLUDED.message,
    status='scheduled',queued_at=NULL,last_error=NULL
  WHERE public.import_invitation_followups.status NOT IN ('sending','sent','failed','needs_review');
END $function$;

CREATE OR REPLACE FUNCTION public.track_import_invitation_state()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE _due timestamptz; _fast boolean; _login boolean; _message text;
BEGIN
  IF TG_OP='INSERT' OR NEW.first_invitation_at IS DISTINCT FROM OLD.first_invitation_at
    OR NEW.first_invitation_channel IS DISTINCT FROM OLD.first_invitation_channel
    OR NEW.invitation_clicked_at IS DISTINCT FROM OLD.invitation_clicked_at
    OR NEW.first_login_at IS DISTINCT FROM OLD.first_login_at THEN
    _fast := NEW.first_invitation_channel='whatsapp' AND NEW.imported_license_number IS NOT NULL
      AND EXISTS(SELECT 1 FROM public.platform_system_settings WHERE id=true AND platform_mode='brokers_only');
    _login := NEW.first_login_at IS NOT NULL OR EXISTS(SELECT 1 FROM auth.users u WHERE u.id=NEW.user_id AND u.last_sign_in_at IS NOT NULL);
    IF _login OR (NOT _fast AND (NEW.invitation_clicked_at IS NOT NULL)) THEN
      UPDATE public.import_invitation_followups SET status='cancelled' WHERE user_id=NEW.user_id AND status IN ('scheduled','pending');
    ELSIF NEW.first_invitation_at IS NOT NULL THEN
      IF _fast THEN
        _due := NEW.first_invitation_at + interval '60 seconds';
        SELECT CASE WHEN p.gender='female' THEN
          'היכנסי עכשיו: החשבון שלך כבר מוכן, וההרשמה חינם. כדאי לך לראות את הנכסים ולהתחיל לעבוד עם הפרסום האוטומטי, סינון הלידים וההתאמות החכמות. זו הצעה חד פעמית מריטה, והיא לא תישלח שוב.' ELSE
          'היכנס עכשיו: החשבון שלך כבר מוכן, וההרשמה חינם. כדאי לך לראות את הנכסים ולהתחיל לעבוד עם הפרסום האוטומטי, סינון הלידים וההתאמות החכמות. זו הצעה חד פעמית מריטה, והיא לא תישלח שוב.' END
          INTO _message FROM public.profiles p WHERE p.id=NEW.user_id;
        PERFORM public.schedule_import_invitation_followup(NEW.user_id,_due,coalesce(_message,'היכנס עכשיו: החשבון שלך כבר מוכן, וההרשמה חינם. זו הצעה חד פעמית מריטה, והיא לא תישלח שוב.'));
      ELSE
        _due := NEW.first_invitation_at + interval '48 hours';
        _message := CASE WHEN NEW.first_invitation_channel='email' THEN
          'רציתי לוודא שההזמנה הגיעה אליך. החשבון כבר מוכן, ואפשר להיכנס דרך הקישור כדי לראות את הכלים שחוסכים עבודה ידנית ומרכזים את העבודה במקום אחד.' ELSE
          'היי, רציתי לוודא שקיבלת את ההזמנה שלי. השארתי לך גישה לנכסים ולהזדמנויות שיכולות להפוך לעסקאות. אם זה רלוונטי עבורך, אשמח שתציץ בקישור:' END
          || ' https://toraff.co.il/auth?invitation=' || coalesce(NEW.invitation_link_token,'') || '&mode=login';
        INSERT INTO public.import_invitation_followups(user_id,channel,due_at,message,status)
        VALUES (NEW.user_id,NEW.first_invitation_channel,_due,_message,'scheduled')
        ON CONFLICT(user_id) DO UPDATE SET channel=EXCLUDED.channel,due_at=EXCLUDED.due_at,message=EXCLUDED.message,
          status='scheduled',queued_at=NULL WHERE public.import_invitation_followups.status IN ('scheduled','pending','cancelled');
      END IF;
    END IF;
  END IF;
  RETURN NEW;
END $function$;

CREATE OR REPLACE FUNCTION public.queue_import_invitation_followup(p_user uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE r public.import_invitation_followups; o public.admin_broker_onboarding; _fast boolean;
BEGIN
  SELECT * INTO r FROM public.import_invitation_followups WHERE user_id=p_user FOR UPDATE;
  SELECT * INTO o FROM public.admin_broker_onboarding WHERE user_id=p_user;
  _fast := r.channel='whatsapp' AND o.imported_license_number IS NOT NULL
    AND EXISTS(SELECT 1 FROM public.platform_system_settings WHERE id=true AND platform_mode='brokers_only');
  IF o.user_id IS NULL OR o.first_login_at IS NOT NULL OR r.due_at>now() OR r.status<>'scheduled'
    OR EXISTS(SELECT 1 FROM auth.users u WHERE u.id=p_user AND u.last_sign_in_at IS NOT NULL)
    OR (NOT _fast AND (o.invitation_clicked_at IS NOT NULL)) THEN
    UPDATE public.import_invitation_followups SET status='cancelled' WHERE user_id=p_user AND status='scheduled';
    RETURN;
  END IF;
  UPDATE public.import_invitation_followups SET status='pending',queued_at=now() WHERE user_id=p_user;
END $function$;

CREATE OR REPLACE FUNCTION public.record_broker_outreach_reply(_broker uuid, _message text, _text text, _reply_to text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE j public.broker_outreach_journeys; o public.admin_broker_onboarding; _event text; _message_body text; _login boolean;
BEGIN
  IF auth.role() IS DISTINCT FROM 'service_role' THEN RAISE EXCEPTION 'forbidden' USING ERRCODE='42501'; END IF;
  SELECT * INTO j FROM public.broker_outreach_journeys WHERE broker_id=_broker FOR UPDATE;
  IF NOT FOUND THEN RETURN; END IF;
  IF trim(_text) ~ '(הסר|הסרה|תסירו|תפסיקו|לא מעוניין|לא מעוניינת|לא מעניין|לא רלוונטי|לא רלוונטית|לא רוצה|תפסיק|עזוב|לא תודה|stop|unsubscribe|remove|do not contact)' THEN
    UPDATE public.broker_outreach_journeys SET opted_out_at=now(),updated_at=now() WHERE broker_id=_broker;
    INSERT INTO public.broker_outreach_events(broker_id,workspace_owner_id,event_key,kind,detail)
      VALUES(_broker,j.workspace_owner_id,'optout:'||_message,'opt_out',jsonb_build_object('text',_text)) ON CONFLICT(event_key) DO NOTHING;
    UPDATE public.import_invitation_followups SET status='cancelled' WHERE user_id=_broker AND status IN ('scheduled','pending');
  ELSIF trim(_text) ~ '(נשמע מעניין|מעניין אותי|מעניין|אשמח|כן|בטח|בהחלט|ספרו לי|ספרי לי|רוצה לשמוע|מוכן|מוכנה|בואו נדבר|בוא נדבר|תתקשרו|תתקשרי|תשלחו|תשלחי|למה מדובר|על מה מדובר|מה זה|מה זאת|מה מציעים|מה אתם מציעים|איך זה עובד|yes|interested|sure)' THEN
    INSERT INTO public.broker_outreach_events(broker_id,workspace_owner_id,event_key,kind,detail)
      VALUES(_broker,j.workspace_owner_id,'positive:'||_message,'positive_reply',jsonb_build_object('text',_text,'reply_to',_reply_to)) ON CONFLICT(event_key) DO NOTHING RETURNING event_key INTO _event;
    IF _event IS NOT NULL THEN
      UPDATE public.broker_outreach_journeys SET interested_at=now(),first_outreach_message_id=coalesce(first_outreach_message_id,_reply_to),updated_at=now(),
        voice_status=CASE WHEN first_otp_login_at IS NULL AND voice_status='not_requested' THEN 'pending' ELSE voice_status END WHERE broker_id=_broker;
      SELECT * INTO o FROM public.admin_broker_onboarding WHERE user_id=_broker;
      _login := o.first_login_at IS NOT NULL OR EXISTS(SELECT 1 FROM auth.users u WHERE u.id=_broker AND u.last_sign_in_at IS NOT NULL);
      IF o.user_id IS NOT NULL AND o.imported_license_number IS NOT NULL AND NOT _login
        AND EXISTS(SELECT 1 FROM public.platform_system_settings WHERE id=true AND platform_mode='brokers_only') THEN
        SELECT CASE WHEN p.gender='female' THEN
          'היכנסי עכשיו: החשבון שלך כבר מוכן, וההרשמה חינם. כדאי לך לראות את הנכסים ולהתחיל לעבוד עם הפרסום האוטומטי, סינון הלידים וההתאמות החכמות. זו הצעה חד פעמית מריטה, והיא לא תישלח שוב.' ELSE
          'היכנס עכשיו: החשבון שלך כבר מוכן, וההרשמה חינם. כדאי לך לראות את הנכסים ולהתחיל לעבוד עם הפרסום האוטומטי, סינון הלידים וההתאמות החכמות. זו הצעה חד פעמית מריטה, והיא לא תישלח שוב.' END
          INTO _message_body FROM public.profiles p WHERE p.id=_broker;
        PERFORM public.schedule_import_invitation_followup(_broker,now()+interval '60 seconds',coalesce(_message_body,'היכנס עכשיו: החשבון שלך כבר מוכן, וההרשמה חינם. זו הצעה חד פעמית מריטה, והיא לא תישלח שוב.'));
      END IF;
    END IF;
  END IF;
END $function$;

CREATE OR REPLACE FUNCTION public.record_broker_outreach_reply(_broker uuid, _message text, _kind text, _text text, _reply_to text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE j public.broker_outreach_journeys; o public.admin_broker_onboarding; _login boolean; _message_body text;
BEGIN
 IF auth.role() IS DISTINCT FROM 'service_role' THEN RAISE EXCEPTION 'forbidden' USING ERRCODE='42501'; END IF;
 IF _kind NOT IN ('positive','opt_out') THEN RAISE EXCEPTION 'invalid_reply_kind'; END IF;
 SELECT * INTO j FROM public.broker_outreach_journeys WHERE broker_id=_broker FOR UPDATE;
 IF NOT FOUND OR NOT j.enabled OR j.outreach_message_id IS NULL OR j.opted_out_at IS NOT NULL OR (_reply_to IS NOT NULL AND _reply_to<>j.outreach_message_id) THEN RETURN NULL; END IF;
 IF EXISTS(SELECT 1 FROM public.broker_outreach_events WHERE event_key='whatsapp:'||_message) THEN RETURN to_jsonb(j); END IF;
 INSERT INTO public.broker_outreach_events(broker_id,workspace_owner_id,event_key,kind,detail) VALUES(_broker,_broker,'whatsapp:'||_message,CASE WHEN _kind='opt_out' THEN 'opt_out' ELSE 'positive_reply' END,jsonb_build_object('text',left(_text,4000),'reply_to',_reply_to));
 UPDATE public.broker_outreach_journeys SET opted_out_at=CASE WHEN _kind='opt_out' THEN now() ELSE opted_out_at END,enabled=CASE WHEN _kind='opt_out' THEN false ELSE enabled END,cancel_requested_at=CASE WHEN _kind='opt_out' THEN now() ELSE cancel_requested_at END,stage=CASE WHEN _kind='opt_out' THEN 'opted_out' ELSE 'interested' END,interested_at=CASE WHEN _kind='positive' THEN COALESCE(interested_at,now()) ELSE interested_at END,voice_status=CASE WHEN _kind='positive' AND voice_status='not_requested' THEN 'pending' ELSE voice_status END,updated_at=now() WHERE broker_id=_broker RETURNING * INTO j;
 IF _kind='opt_out' THEN
  UPDATE public.import_invitation_followups SET status='cancelled' WHERE user_id=_broker AND status IN ('scheduled','pending');
 ELSIF j.outreach_channel='whatsapp' THEN
  SELECT * INTO o FROM public.admin_broker_onboarding WHERE user_id=_broker;
  _login := o.first_login_at IS NOT NULL OR EXISTS(SELECT 1 FROM auth.users u WHERE u.id=_broker AND u.last_sign_in_at IS NOT NULL);
  IF o.user_id IS NOT NULL AND o.imported_license_number IS NOT NULL AND NOT _login
    AND EXISTS(SELECT 1 FROM public.platform_system_settings WHERE id=true AND platform_mode='brokers_only') THEN
   SELECT CASE WHEN p.gender='female' THEN
    'היכנסי עכשיו: החשבון שלך כבר מוכן, וההרשמה חינם. כדאי לך לראות את הנכסים ולהתחיל לעבוד עם הפרסום האוטומטי, סינון הלידים וההתאמות החכמות. זו הצעה חד פעמית מריטה, והיא לא תישלח שוב.' ELSE
    'היכנס עכשיו: החשבון שלך כבר מוכן, וההרשמה חינם. כדאי לך לראות את הנכסים ולהתחיל לעבוד עם הפרסום האוטומטי, סינון הלידים וההתאמות החכמות. זו הצעה חד פעמית מריטה, והיא לא תישלח שוב.' END
    INTO _message_body FROM public.profiles p WHERE p.id=_broker;
   PERFORM public.schedule_import_invitation_followup(_broker,now()+interval '60 seconds',coalesce(_message_body,'היכנס עכשיו: החשבון שלך כבר מוכן, וההרשמה חינם. זו הצעה חד פעמית מריטה, והיא לא תישלח שוב.'));
  END IF;
 END IF;
 RETURN to_jsonb(j);
END $function$;