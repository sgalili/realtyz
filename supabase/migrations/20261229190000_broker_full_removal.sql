-- A broker who asks in writing to stop all contact and remove their details: the account is archived,
-- every listing of theirs comes off the site, and the number goes on the removal list.
CREATE OR REPLACE FUNCTION public.is_removal_request(_text text)
RETURNS boolean LANGUAGE sql IMMUTABLE AS $$
  SELECT coalesce(_text,'') ~* '(הסר|להסיר|תסיר|הסירו|תורידו אותי|הורידו אותי|תפסיק|הפסיקו|אל תשלח|לא לשלוח|לא ליצור (איתי |אתי )?קשר|אל תיצרו (איתי |אתי )?קשר|לא לפנות אליי|אל תפנו אליי|stop|unsubscribe)'
$$;

CREATE OR REPLACE FUNCTION public.mark_broker_declined_reply(_broker uuid, _message text, _text text)
RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $$
DECLARE _removal boolean := public.is_removal_request(_text); _ph text; _listings integer := 0;
BEGIN
  IF auth.role() IS DISTINCT FROM 'service_role' THEN RAISE EXCEPTION 'forbidden' USING ERRCODE='42501'; END IF;
  INSERT INTO public.broker_outreach_events(broker_id,workspace_owner_id,event_key,kind,detail)
  VALUES(_broker,_broker,'decline:'||coalesce(_message,gen_random_uuid()::text),'opt_out',jsonb_build_object('text',left(coalesce(_text,''),500),'reason',CASE WHEN _removal THEN 'removal_request' ELSE 'declined_reply' END,'inbound_message_id',_message))
  ON CONFLICT DO NOTHING;
  UPDATE public.broker_outreach_journeys
     SET opted_out_at=coalesce(opted_out_at,now()), enabled=false, cancel_requested_at=coalesce(cancel_requested_at,now())
   WHERE broker_id=_broker;
  UPDATE public.import_invitation_followups SET status='cancelled' WHERE user_id=_broker AND status IN ('scheduled','pending');
  UPDATE public.rita_scheduled_invites SET status='cancelled', result=jsonb_build_object('reason','declined_reply') WHERE user_id=_broker AND status='pending';
  IF _removal THEN
    FOR _ph IN
      SELECT p.phone FROM public.profiles p WHERE p.id=_broker AND p.phone IS NOT NULL
      UNION SELECT c.whatsapp_phone FROM public.broker_whatsapp_contacts c WHERE c.broker_id=_broker AND c.whatsapp_phone IS NOT NULL
    LOOP
      PERFORM public.suppress_contact(_broker, _ph, 'removal_request', _text, _message);
    END LOOP;
    -- Never a Super Admin account.
    IF NOT EXISTS (SELECT 1 FROM public.user_roles r WHERE r.user_id=_broker AND r.role='super_admin') THEN
      UPDATE public.listings SET is_published=false, status='inactive', distribution_paused=true, distribution_paused_at=coalesce(distribution_paused_at,now())
       WHERE coalesce(workspace_owner_id,user_id)=_broker OR user_id=_broker;
      GET DIAGNOSTICS _listings = ROW_COUNT;
      UPDATE public.profiles SET archived_at=coalesce(archived_at,now()) WHERE id=_broker;
    END IF;
  END IF;
  INSERT INTO public.audit_logs(actor_id,action,target_table,target_id,details)
  VALUES(NULL,CASE WHEN _removal THEN 'broker_removal_request' ELSE 'broker_declined_reply' END,'profiles',_broker::text,jsonb_build_object('text',left(coalesce(_text,''),200),'message_id',_message,'listings_removed',_listings));
  RETURN true;
END $$;
REVOKE ALL ON FUNCTION public.mark_broker_declined_reply(uuid,text,text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.mark_broker_declined_reply(uuid,text,text) TO service_role;

INSERT INTO public.deploy_migrations_applied(name) VALUES ('20261229190000_broker_full_removal') ON CONFLICT DO NOTHING;
