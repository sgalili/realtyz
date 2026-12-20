-- An invitation that WhatsApp could not deliver starts an immediate Yad2 re-check from the scanner line, ahead of the queue.
-- Yad2 gives the same number: the broker's card moves to the archive. Yad2 gives a new number: the saved number is replaced
-- (the existing re-check rules), the old invitation is cleared, and the invitation is sent again automatically, once.
ALTER TABLE public.broker_wa_audit_samples
  ADD COLUMN IF NOT EXISTS auto boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS auto_source_message text,
  ADD COLUMN IF NOT EXISTS auto_actor uuid,
  ADD COLUMN IF NOT EXISTS auto_outcome text,
  ADD COLUMN IF NOT EXISTS auto_resend_status text,
  ADD COLUMN IF NOT EXISTS auto_resend_at timestamptz,
  ADD COLUMN IF NOT EXISTS auto_resend_error text;
CREATE UNIQUE INDEX IF NOT EXISTS broker_wa_audit_samples_auto_source ON public.broker_wa_audit_samples(auto_source_message) WHERE auto_source_message IS NOT NULL;
CREATE INDEX IF NOT EXISTS broker_wa_audit_samples_auto_resend ON public.broker_wa_audit_samples(auto_resend_status) WHERE auto_resend_status IN ('pending','sending');

-- Server only. Starts one automatic re-check for an undelivered invitation; never twice for the same message,
-- at most twice a week per broker, and never for someone who already signed in or is archived.
CREATE OR REPLACE FUNCTION public.broker_wa_auto_recheck(_broker uuid, _actor uuid, _message text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE run uuid := gen_random_uuid(); r record; jid uuid; top bigint;
BEGIN
 IF _broker IS NULL OR _actor IS NULL OR coalesce(_message,'')='' THEN RETURN jsonb_build_object('ok',false,'error','missing'); END IF;
 IF EXISTS(SELECT 1 FROM public.broker_wa_audit_samples WHERE auto_source_message=_message) THEN RETURN jsonb_build_object('ok',true,'duplicate',true); END IF;
 IF NOT public.has_role(_actor,'super_admin') THEN RETURN jsonb_build_object('ok',false,'error','actor'); END IF;
 IF NOT EXISTS(SELECT 1 FROM public.broker_wa_scanner_settings WHERE id AND enabled AND NOT paused AND scanner_phone IS NOT NULL) THEN RETURN jsonb_build_object('ok',false,'error','scanner_not_active'); END IF;
 IF NOT EXISTS(SELECT 1 FROM public.admin_broker_onboarding o WHERE o.user_id=_broker AND o.first_login_at IS NULL)
    OR EXISTS(SELECT 1 FROM public.profiles p WHERE p.id=_broker AND p.archived_at IS NOT NULL) THEN RETURN jsonb_build_object('ok',false,'error','not_waiting'); END IF;
 IF (SELECT count(*) FROM public.broker_wa_audit_samples WHERE broker_id=_broker AND auto AND created_at>now()-interval '7 days')>=2 THEN RETURN jsonb_build_object('ok',false,'error','limit'); END IF;
 IF EXISTS(SELECT 1 FROM public.broker_wa_scanner_jobs a WHERE a.broker_id=_broker AND a.status IN('pending_source','reading_source','ready','sending','awaiting_reply')) THEN RETURN jsonb_build_object('ok',false,'error','busy'); END IF;
 SELECT bc.whatsapp_phone, bc.source_url contact_source, l.id listing_id, l.source_url listing_url INTO r
  FROM (SELECT _broker AS broker_id) b
  LEFT JOIN public.broker_whatsapp_contacts bc ON bc.broker_id=b.broker_id AND bc.workspace_owner_id=b.broker_id
  LEFT JOIN LATERAL (
   SELECT li.id, li.source_url FROM public.listings li
   WHERE li.user_id=b.broker_id AND li.workspace_owner_id=b.broker_id AND li.source='yad2'
     AND li.source_url ~ '^https://www\.yad2\.co\.il/realestate/item/[a-zA-Z0-9]+(\?.*)?$'
   ORDER BY EXISTS(SELECT 1 FROM public.broker_wa_scanner_jobs x WHERE x.broker_id=b.broker_id AND x.listing_id=li.id), li.created_at DESC LIMIT 1) l ON true;
 IF r.listing_id IS NULL OR NOT public.scanner_broker_eligible(_broker, r.listing_id, _actor, r.listing_url) THEN RETURN jsonb_build_object('ok',false,'error','no_yad2_listing'); END IF;
 SELECT coalesce(max(queue_priority),0)+1 INTO top FROM public.broker_wa_scanner_jobs WHERE status IN('pending_source','reading_source','ready');
 INSERT INTO public.broker_wa_scanner_jobs(broker_id,workspace_owner_id,listing_id,source_url,created_by,consent_at,verify_only,created_at,next_source_at,queue_priority)
  VALUES(_broker,_broker,r.listing_id,r.listing_url,_actor,now(),true,now(),now(),top) ON CONFLICT DO NOTHING RETURNING id INTO jid;
 IF jid IS NULL THEN RETURN jsonb_build_object('ok',false,'error','busy'); END IF;
 INSERT INTO public.broker_wa_audit_samples(run_id,broker_id,saved_phone,saved_source,job_id,created_at,reset_invite,auto,auto_source_message,auto_actor)
  VALUES(run,_broker,r.whatsapp_phone,coalesce(r.contact_source,'yad2'),jid,now(),true,true,_message,_actor);
 INSERT INTO public.audit_logs(actor_id,action,target_table,target_id,details)
  VALUES(_actor,'system.broker_wa_auto_recheck','broker_wa_audit_samples',run::text,jsonb_build_object('broker_id',_broker,'job_id',jid,'message_id',_message));
 RETURN jsonb_build_object('ok',true,'run_id',run,'job_id',jid);
END $$;
REVOKE ALL ON FUNCTION public.broker_wa_auto_recheck(uuid,uuid,text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.broker_wa_auto_recheck(uuid,uuid,text) TO service_role;

-- The trigger: a failed delivery of the official invitation. Never breaks the delivery update itself.
CREATE OR REPLACE FUNCTION public.broker_invite_failed_auto_recheck()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
 BEGIN
  PERFORM public.broker_wa_auto_recheck(NEW.broker_id, NEW.created_by, NEW.message_id);
 EXCEPTION WHEN OTHERS THEN
  INSERT INTO public.audit_logs(actor_id,action,target_table,target_id,details)
   VALUES(NULL,'system.broker_wa_auto_recheck_error','broker_invitation_sends',NEW.broker_id::text,jsonb_build_object('error',left(SQLERRM,300),'message_id',NEW.message_id));
 END;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.broker_invite_failed_auto_recheck() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS broker_invite_failed_auto_recheck ON public.broker_invitation_sends;
CREATE TRIGGER broker_invite_failed_auto_recheck AFTER UPDATE OF delivery_status ON public.broker_invitation_sends
 FOR EACH ROW WHEN (NEW.delivery_status='failed' AND OLD.delivery_status IS DISTINCT FROM 'failed' AND NEW.message_id IS NOT NULL)
 EXECUTE FUNCTION public.broker_invite_failed_auto_recheck();

-- The outcome. Runs after the existing invite reset (trigger names sort it last).
CREATE OR REPLACE FUNCTION public.broker_wa_auto_recheck_outcome()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
 IF NEW.result='match' AND OLD.result IS NULL THEN
  UPDATE public.profiles p SET archived_at=now() WHERE p.id=NEW.broker_id AND p.archived_at IS NULL
   AND NOT EXISTS(SELECT 1 FROM public.user_roles ur WHERE ur.user_id=p.id AND ur.role='super_admin')
   AND EXISTS(SELECT 1 FROM public.admin_broker_onboarding o WHERE o.user_id=p.id AND o.first_login_at IS NULL);
  NEW.auto_outcome := 'archived';
  INSERT INTO public.audit_logs(actor_id,action,target_table,target_id,details)
   VALUES(NEW.auto_actor,'system.broker_wa_auto_archived','profiles',NEW.broker_id::text,jsonb_build_object('phone',NEW.saved_phone,'reason','undelivered_same_number_in_yad2'));
 ELSIF NEW.fixed_at IS NOT NULL AND OLD.fixed_at IS NULL THEN
  NEW.auto_outcome := 'number_replaced';
  NEW.auto_resend_status := 'pending';
 ELSIF NEW.result IS NOT NULL AND OLD.result IS NULL THEN
  NEW.auto_outcome := coalesce(NEW.auto_outcome,'needs_review');
 END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.broker_wa_auto_recheck_outcome() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS broker_wa_recheck_zz_auto_outcome ON public.broker_wa_audit_samples;
CREATE TRIGGER broker_wa_recheck_zz_auto_outcome BEFORE UPDATE OF result, fixed_at ON public.broker_wa_audit_samples
 FOR EACH ROW WHEN (NEW.auto) EXECUTE FUNCTION public.broker_wa_auto_recheck_outcome();

-- The minute dispatcher claims a pending resend before sending it, so it goes out once.
CREATE OR REPLACE FUNCTION public.claim_broker_wa_auto_resends(_limit int DEFAULT 5)
RETURNS TABLE(id uuid, broker_id uuid, auto_actor uuid) LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
 IF auth.role() IS DISTINCT FROM 'service_role' THEN RAISE EXCEPTION 'forbidden' USING ERRCODE='42501'; END IF;
 RETURN QUERY UPDATE public.broker_wa_audit_samples s SET auto_resend_status='sending', auto_resend_at=now()
  WHERE s.id IN (SELECT x.id FROM public.broker_wa_audit_samples x WHERE x.auto AND x.auto_resend_status='pending' ORDER BY x.fixed_at LIMIT greatest(1,least(_limit,10)) FOR UPDATE SKIP LOCKED)
  RETURNING s.id, s.broker_id, s.auto_actor;
END $$;
REVOKE ALL ON FUNCTION public.claim_broker_wa_auto_resends(int) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_broker_wa_auto_resends(int) TO service_role;

-- Results show what the automatic rule did.
DROP FUNCTION IF EXISTS public.get_broker_wa_audit_sample();
CREATE FUNCTION public.get_broker_wa_audit_sample()
RETURNS TABLE(broker_id uuid, full_name text, saved_phone text, found_phone text, result text, name_ok boolean,
  job_status text, reply_text text, created_at timestamptz, checked_at timestamptz, fixed_at timestamptz, invite_reset_at timestamptz,
  job_updated_at timestamptz, reply_deadline timestamptz, send_reserved_at timestamptz, last_error text,
  auto boolean, auto_outcome text, auto_resend_status text)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public AS $$
DECLARE run uuid;
BEGIN
 IF NOT public.has_role(auth.uid(),'super_admin') THEN RAISE EXCEPTION 'forbidden' USING ERRCODE='42501'; END IF;
 SELECT s.run_id INTO run FROM public.broker_wa_audit_samples s ORDER BY s.created_at DESC LIMIT 1;
 RETURN QUERY SELECT s.broker_id, p.full_name, s.saved_phone, s.found_phone, s.result, s.name_ok, j.status, left(s.reply_text,600), s.created_at, s.checked_at, s.fixed_at, s.invite_reset_at,
   j.updated_at, j.reply_deadline, j.send_reserved_at, j.last_error, s.auto, s.auto_outcome, s.auto_resend_status
  FROM public.broker_wa_audit_samples s JOIN public.broker_wa_scanner_jobs j ON j.id=s.job_id LEFT JOIN public.profiles p ON p.id=s.broker_id
  WHERE s.run_id=run ORDER BY s.checked_at DESC NULLS LAST, p.full_name;
END $$;
REVOKE ALL ON FUNCTION public.get_broker_wa_audit_sample() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_broker_wa_audit_sample() TO authenticated;

-- Invitations that already failed in the last 3 days get the same check now.
DO $$ DECLARE b record; BEGIN
 FOR b IN SELECT DISTINCT ON (s.broker_id) s.broker_id, s.created_by, s.message_id FROM public.broker_invitation_sends s
   WHERE s.delivery_status='failed' AND s.message_id IS NOT NULL AND coalesce(s.delivery_status_at,s.created_at)>now()-interval '3 days'
     AND NOT EXISTS(SELECT 1 FROM public.broker_invitation_sends n WHERE n.broker_id=s.broker_id AND n.created_at>s.created_at AND n.message_id IS NOT NULL)
   ORDER BY s.broker_id, s.created_at DESC LIMIT 100 LOOP
  BEGIN PERFORM public.broker_wa_auto_recheck(b.broker_id, b.created_by, b.message_id); EXCEPTION WHEN OTHERS THEN NULL; END;
 END LOOP;
END $$;

INSERT INTO public.deploy_migrations_applied(name) VALUES ('20261220260000_invite_undelivered_auto_recheck') ON CONFLICT DO NOTHING;
