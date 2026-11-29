ALTER TABLE public.import_invitation_followups
  ADD COLUMN IF NOT EXISTS sent_at timestamptz,
  ADD COLUMN IF NOT EXISTS provider_message_id text,
  ADD COLUMN IF NOT EXISTS last_error text;

ALTER TABLE public.import_invitation_followups DROP CONSTRAINT IF EXISTS import_invitation_followups_status_check;
ALTER TABLE public.import_invitation_followups ADD CONSTRAINT import_invitation_followups_status_check
  CHECK (status IN ('scheduled','pending','sending','sent','failed','needs_review','cancelled'));

CREATE OR REPLACE FUNCTION public.schedule_import_invitation_followup(_user uuid, _due timestamptz, _message text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE _name text := 'import-invitation-' || _user::text; _status text; _id bigint;
BEGIN
  SELECT cron_job_id INTO _id FROM public.import_invitation_followups WHERE user_id=_user;
  IF _id IS NOT NULL THEN PERFORM cron.unschedule(_id); END IF;
  INSERT INTO public.import_invitation_followups(user_id,channel,due_at,message,status)
  VALUES (_user,'whatsapp',_due,_message,'scheduled')
  ON CONFLICT(user_id) DO UPDATE SET channel='whatsapp',due_at=EXCLUDED.due_at,message=EXCLUDED.message,
    status='scheduled',queued_at=NULL,cron_job_id=NULL,last_error=NULL
  WHERE public.import_invitation_followups.status NOT IN ('sending','sent','failed','needs_review');
  SELECT status INTO _status FROM public.import_invitation_followups WHERE user_id=_user;
  IF _status='scheduled' THEN
    UPDATE public.import_invitation_followups
      SET cron_job_id=cron.schedule(_name,_due,format('SELECT public.queue_import_invitation_followup(%L::uuid);',_user))
      WHERE user_id=_user;
  END IF;
END $$;
REVOKE ALL ON FUNCTION public.schedule_import_invitation_followup(uuid,timestamptz,text) FROM PUBLIC,anon,authenticated;

CREATE OR REPLACE FUNCTION public.track_import_invitation_state()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE _due timestamptz; _id bigint; _fast boolean; _login boolean; _message text;
BEGIN
  IF TG_OP='INSERT' OR NEW.first_invitation_at IS DISTINCT FROM OLD.first_invitation_at
    OR NEW.first_invitation_channel IS DISTINCT FROM OLD.first_invitation_channel
    OR NEW.invitation_clicked_at IS DISTINCT FROM OLD.invitation_clicked_at
    OR NEW.first_login_at IS DISTINCT FROM OLD.first_login_at THEN
    _fast := NEW.first_invitation_channel='whatsapp' AND NEW.imported_license_number IS NOT NULL
      AND EXISTS(SELECT 1 FROM public.platform_system_settings WHERE id=true AND platform_mode='brokers_only');
    _login := NEW.first_login_at IS NOT NULL OR EXISTS(SELECT 1 FROM auth.users u WHERE u.id=NEW.user_id AND u.last_sign_in_at IS NOT NULL);
    IF _login OR (NOT _fast AND (NEW.invitation_clicked_at IS NOT NULL
      OR EXISTS(SELECT 1 FROM public.broker_email_consents c WHERE c.broker_id=NEW.user_id AND c.last_clicked_at IS NOT NULL))) THEN
      SELECT cron_job_id INTO _id FROM public.import_invitation_followups WHERE user_id=NEW.user_id;
      UPDATE public.import_invitation_followups SET status='cancelled' WHERE user_id=NEW.user_id AND status IN ('scheduled','pending');
      IF _id IS NOT NULL THEN PERFORM cron.unschedule(_id); END IF;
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
          status='scheduled',queued_at=NULL,cron_job_id=NULL WHERE public.import_invitation_followups.status IN ('scheduled','pending','cancelled');
        IF EXISTS(SELECT 1 FROM public.import_invitation_followups WHERE user_id=NEW.user_id AND status='scheduled') THEN
          UPDATE public.import_invitation_followups SET cron_job_id=cron.schedule('import-invitation-'||NEW.user_id::text,_due,
            format('SELECT public.queue_import_invitation_followup(%L::uuid);',NEW.user_id)) WHERE user_id=NEW.user_id;
        END IF;
      END IF;
    END IF;
  END IF;
  RETURN NEW;
END $$;

CREATE OR REPLACE FUNCTION public.queue_import_invitation_followup(p_user uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE r public.import_invitation_followups; o public.admin_broker_onboarding; _fast boolean;
BEGIN
  SELECT * INTO r FROM public.import_invitation_followups WHERE user_id=p_user FOR UPDATE;
  SELECT * INTO o FROM public.admin_broker_onboarding WHERE user_id=p_user;
  _fast := r.channel='whatsapp' AND o.imported_license_number IS NOT NULL
    AND EXISTS(SELECT 1 FROM public.platform_system_settings WHERE id=true AND platform_mode='brokers_only');
  IF o.user_id IS NULL OR o.first_login_at IS NOT NULL OR r.due_at>now() OR r.status<>'scheduled'
    OR EXISTS(SELECT 1 FROM auth.users u WHERE u.id=p_user AND u.last_sign_in_at IS NOT NULL)
    OR (NOT _fast AND (o.invitation_clicked_at IS NOT NULL
      OR EXISTS(SELECT 1 FROM public.broker_email_consents c WHERE c.broker_id=p_user AND c.last_clicked_at IS NOT NULL))) THEN
    UPDATE public.import_invitation_followups SET status='cancelled' WHERE user_id=p_user AND status='scheduled';
    RETURN;
  END IF;
  UPDATE public.import_invitation_followups SET status='pending',queued_at=now() WHERE user_id=p_user;
  IF r.cron_job_id IS NOT NULL THEN PERFORM cron.unschedule(r.cron_job_id); END IF;
END $$;

CREATE OR REPLACE FUNCTION public.claim_import_invitation_followup(_user uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE r public.import_invitation_followups; o public.admin_broker_onboarding; p public.profiles; c public.broker_whatsapp_contacts; _count integer; _saved_phone text;
BEGIN
  IF auth.role() IS DISTINCT FROM 'service_role' THEN RAISE EXCEPTION 'forbidden' USING ERRCODE='42501'; END IF;
  SELECT * INTO r FROM public.import_invitation_followups WHERE user_id=_user FOR UPDATE;
  SELECT * INTO o FROM public.admin_broker_onboarding WHERE user_id=_user;
  SELECT * INTO p FROM public.profiles WHERE id=_user;
  SELECT whatsapp_phone INTO _saved_phone FROM public.broker_whatsapp_contacts WHERE broker_id=_user AND workspace_owner_id=_user LIMIT 1;
  SELECT count(*) INTO _count FROM public.broker_whatsapp_contacts WHERE whatsapp_phone=_saved_phone;
  SELECT * INTO c FROM public.broker_whatsapp_contacts WHERE broker_id=_user AND workspace_owner_id=_user LIMIT 1;
  IF r.user_id IS NULL OR r.status NOT IN ('scheduled','pending') OR r.due_at>now() OR r.channel<>'whatsapp'
    OR o.user_id IS NULL OR o.imported_license_number IS NULL OR o.first_login_at IS NOT NULL
    OR coalesce(o.invited_at,o.email_invited_at) IS NULL OR nullif(o.invitation_link_token,'') IS NULL
    OR c.broker_id IS NULL OR _count<>1 OR p.id IS NULL OR o.created_by IS NULL
    OR EXISTS(SELECT 1 FROM auth.users u WHERE u.id=_user AND u.last_sign_in_at IS NOT NULL)
    OR EXISTS(SELECT 1 FROM public.demo_view_accounts d WHERE d.user_id=_user)
    OR NOT EXISTS(SELECT 1 FROM public.platform_system_settings WHERE id=true AND platform_mode='brokers_only')
    OR EXISTS(SELECT 1 FROM public.broker_outreach_journeys j WHERE j.broker_id=_user AND (j.opted_out_at IS NOT NULL OR NOT j.enabled)) THEN
    IF r.user_id IS NOT NULL AND r.status IN ('scheduled','pending') THEN UPDATE public.import_invitation_followups SET status='cancelled' WHERE user_id=_user; END IF;
    RETURN NULL;
  END IF;
  UPDATE public.import_invitation_followups SET status='sending',queued_at=now(),last_error=NULL WHERE user_id=_user;
  RETURN jsonb_build_object('user_id',_user,'phone',c.whatsapp_phone,'full_name',p.full_name,'gender',p.gender,
    'created_by',o.created_by,'invitation_link_token',o.invitation_link_token);
END $$;
REVOKE ALL ON FUNCTION public.claim_import_invitation_followup(uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.claim_import_invitation_followup(uuid) TO service_role;

CREATE OR REPLACE FUNCTION public.finish_import_invitation_followup(_user uuid,_message text,_message_id text,_error text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE r public.import_invitation_followups; o public.admin_broker_onboarding;
BEGIN
  IF auth.role() IS DISTINCT FROM 'service_role' THEN RAISE EXCEPTION 'forbidden' USING ERRCODE='42501'; END IF;
  SELECT * INTO r FROM public.import_invitation_followups WHERE user_id=_user FOR UPDATE;
  IF r.user_id IS NULL OR r.status<>'sending' THEN RETURN; END IF;
  SELECT * INTO o FROM public.admin_broker_onboarding WHERE user_id=_user;
  UPDATE public.import_invitation_followups SET message=_message,status=CASE WHEN _message_id IS NOT NULL THEN 'sent' ELSE 'needs_review' END,
    sent_at=CASE WHEN _message_id IS NOT NULL THEN now() END,provider_message_id=_message_id,last_error=nullif(left(coalesce(_error,''),500),'') WHERE user_id=_user;
  IF _message_id IS NOT NULL THEN
    INSERT INTO public.broker_invitation_sends(request_id,broker_id,created_by,template_name,status,message_id)
    VALUES (_user,_user,o.created_by,'broker_followup_60s','accepted',_message_id) ON CONFLICT(request_id) DO NOTHING;
  END IF;
  INSERT INTO public.broker_outreach_events(broker_id,workspace_owner_id,event_key,kind,detail)
  VALUES (_user,_user,'followup-60s-'||CASE WHEN _message_id IS NOT NULL THEN 'accepted' ELSE 'needs-review' END||':'||_user::text,
    CASE WHEN _message_id IS NOT NULL THEN 'followup_60s_accepted' ELSE 'followup_60s_needs_review' END,
    jsonb_build_object('message_id',_message_id,'error',_error)) ON CONFLICT(event_key) DO NOTHING;
END $$;
REVOKE ALL ON FUNCTION public.finish_import_invitation_followup(uuid,text,text,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.finish_import_invitation_followup(uuid,text,text,text) TO service_role;

CREATE OR REPLACE FUNCTION public.record_broker_outreach_reply(_broker uuid,_message text,_text text,_reply_to text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE j public.broker_outreach_journeys; o public.admin_broker_onboarding; _event text; _message_body text; _login boolean; _followup_cron bigint;
BEGIN
  IF auth.role() IS DISTINCT FROM 'service_role' THEN RAISE EXCEPTION 'forbidden' USING ERRCODE='42501'; END IF;
  SELECT * INTO j FROM public.broker_outreach_journeys WHERE broker_id=_broker FOR UPDATE;
  IF NOT FOUND THEN RETURN; END IF;
  IF trim(_text) ~ '(הסר|הסרה|תסירו|תפסיקו|לא מעוניין|לא מעוניינת|לא מעניין|לא רלוונטי|לא רלוונטית|לא רוצה|תפסיק|עזוב|לא תודה|stop|unsubscribe|remove|do not contact)' THEN
    UPDATE public.broker_outreach_journeys SET opted_out_at=now(),updated_at=now() WHERE broker_id=_broker;
    INSERT INTO public.broker_outreach_events(broker_id,workspace_owner_id,event_key,kind,detail)
      VALUES(_broker,j.workspace_owner_id,'optout:'||_message,'opt_out',jsonb_build_object('text',_text)) ON CONFLICT(event_key) DO NOTHING;
    SELECT cron_job_id INTO _followup_cron FROM public.import_invitation_followups WHERE user_id=_broker;
    UPDATE public.import_invitation_followups SET status='cancelled' WHERE user_id=_broker AND status IN ('scheduled','pending');
    IF _followup_cron IS NOT NULL THEN PERFORM cron.unschedule(_followup_cron); END IF;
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
END $$;

CREATE OR REPLACE FUNCTION public.prepare_invited_broker_reply(_phone text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE o public.admin_broker_onboarding; j public.broker_outreach_journeys; c public.broker_whatsapp_contacts;
BEGIN
 IF auth.role() IS DISTINCT FROM 'service_role' THEN RAISE EXCEPTION 'forbidden' USING ERRCODE='42501'; END IF;
 SELECT * INTO c FROM public.broker_whatsapp_contacts WHERE whatsapp_phone=_phone AND workspace_owner_id=broker_id LIMIT 1;
 IF c.broker_id IS NULL OR (SELECT count(*) FROM public.broker_whatsapp_contacts WHERE whatsapp_phone=_phone)<>1 THEN RETURN NULL; END IF;
 SELECT * INTO o FROM public.admin_broker_onboarding WHERE user_id=c.broker_id AND coalesce(invited_at,email_invited_at) IS NOT NULL AND invitation_link_token IS NOT NULL AND imported_license_number IS NOT NULL;
 IF o.user_id IS NULL OR EXISTS(SELECT 1 FROM public.demo_view_accounts d WHERE d.user_id=o.user_id)
   OR EXISTS(SELECT 1 FROM public.user_roles r WHERE r.user_id=o.user_id AND r.role IN ('developer','marketing_company'))
   OR NOT EXISTS(SELECT 1 FROM public.platform_system_settings WHERE id=true AND platform_mode='brokers_only') THEN RETURN NULL; END IF;
 INSERT INTO public.broker_outreach_journeys(broker_id,workspace_owner_id) VALUES(o.user_id,o.user_id) ON CONFLICT(broker_id) DO NOTHING;
 SELECT * INTO j FROM public.broker_outreach_journeys WHERE broker_id=o.user_id;
 IF NOT j.enabled OR j.opted_out_at IS NOT NULL THEN RETURN NULL; END IF;
 RETURN jsonb_build_object('broker_id',o.user_id,'workspace_owner_id',o.user_id,'channel',CASE WHEN o.invited_at IS NOT NULL THEN 'whatsapp' ELSE 'email' END,'voice_status',j.voice_status,'first_otp_login_at',j.first_otp_login_at,'voice_message_id',j.voice_message_id);
END $$;