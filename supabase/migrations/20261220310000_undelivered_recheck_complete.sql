-- Undelivered WhatsApp (official invitation or Rita's message): re-check the number in Yad2 from the scanner line.
-- New number from Yad2: it replaces the saved one everywhere (contact, CRM cards) and the invitation is sent again, once.
-- Same number, or no number at all: the broker moves to the archive and leaves the waiting list.

-- 1) Rita's failed messages start the same automatic re-check as a failed official invitation.
CREATE OR REPLACE FUNCTION public.rita_message_failed_auto_recheck()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE u uuid; actor uuid;
BEGIN
 BEGIN
  SELECT s.user_id INTO u FROM public.rita_live_sessions s WHERE s.id=NEW.session_id;
  IF u IS NOT NULL AND EXISTS(SELECT 1 FROM public.admin_broker_onboarding o WHERE o.user_id=u AND o.first_login_at IS NULL) THEN
   SELECT j.created_by INTO actor FROM public.broker_wa_scanner_jobs j WHERE public.has_role(j.created_by,'super_admin') ORDER BY j.created_at DESC LIMIT 1;
   IF actor IS NOT NULL THEN PERFORM public.broker_wa_auto_recheck(u, actor, 'rita:'||NEW.external_id); END IF;
  END IF;
 EXCEPTION WHEN OTHERS THEN
  INSERT INTO public.audit_logs(actor_id,action,target_table,target_id,details)
   VALUES(NULL,'system.broker_wa_auto_recheck_error','rita_live_messages',NEW.id::text,jsonb_build_object('error',left(SQLERRM,300)));
 END;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.rita_message_failed_auto_recheck() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS rita_message_failed_auto_recheck ON public.rita_live_messages;
CREATE TRIGGER rita_message_failed_auto_recheck AFTER UPDATE OF delivery_status ON public.rita_live_messages
 FOR EACH ROW WHEN (NEW.delivery_status='failed' AND OLD.delivery_status IS DISTINCT FROM 'failed' AND NEW.role='assistant' AND NEW.external_id IS NOT NULL)
 EXECUTE FUNCTION public.rita_message_failed_auto_recheck();

-- 2) The final outcome, once the Yad2 check of an automatic re-check ends.
CREATE OR REPLACE FUNCTION public.broker_wa_auto_recheck_finish()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE s record; ph text; old_phone text;
BEGIN
 SELECT * INTO s FROM public.broker_wa_audit_samples x WHERE x.job_id=NEW.id AND x.auto ORDER BY x.created_at DESC LIMIT 1;
 IF s.id IS NULL OR s.auto_outcome IN ('archived','archived_no_number') THEN RETURN NEW; END IF;
 ph := s.found_phone;
 -- A new number named by the broker in Yad2, not replaced yet (no saved contact, or one typed by hand): save it now.
 IF s.fixed_at IS NULL AND s.result='mismatch' AND coalesce(s.name_ok,false) AND ph ~ '^9725[0-9]{8}$'
    AND ph NOT IN('972559895695','972537983832')
    AND NOT EXISTS(SELECT 1 FROM public.broker_whatsapp_shared_numbers WHERE whatsapp_phone=ph)
    AND NOT EXISTS(SELECT 1 FROM public.broker_whatsapp_contacts WHERE whatsapp_phone=ph AND broker_id<>s.broker_id) THEN
  UPDATE public.broker_whatsapp_contacts SET whatsapp_phone=ph, whatsapp_link='https://wa.me/'||ph, source_url=NEW.source_url, discovered_at=now()
   WHERE broker_id=s.broker_id;
  IF NOT FOUND THEN
   INSERT INTO public.broker_whatsapp_contacts(broker_id,workspace_owner_id,whatsapp_phone,whatsapp_link,source_url,discovered_at)
    VALUES(s.broker_id,s.broker_id,ph,'https://wa.me/'||ph,NEW.source_url,now()) ON CONFLICT(broker_id) DO NOTHING;
  END IF;
  UPDATE public.broker_wa_audit_samples SET fixed_at=now() WHERE id=s.id;
  s.fixed_at := now();
 END IF;
 IF s.fixed_at IS NOT NULL THEN
  -- The new number is the WhatsApp number on the broker's CRM cards too.
  SELECT p.phone INTO old_phone FROM public.profiles p WHERE p.id=s.broker_id;
  UPDATE public.leads l SET preferences=coalesce(l.preferences,'{}'::jsonb) || jsonb_build_object('whatsapp_number', ph)
   WHERE public.has_role(l.workspace_owner_id,'super_admin') AND ph IS NOT NULL
     AND right(regexp_replace(coalesce(l.phone_number,''),'\D','','g'),9) IN (
       right(regexp_replace(coalesce(old_phone,''),'\D','','g'),9), right(regexp_replace(coalesce(s.saved_phone,''),'\D','','g'),9))
     AND length(regexp_replace(coalesce(l.phone_number,''),'\D','','g'))>=9;
  RETURN NEW;
 END IF;
 IF s.result='match' THEN RETURN NEW; END IF; -- archived by the existing rule
 -- No other number from Yad2: the broker moves to the archive.
 UPDATE public.profiles p SET archived_at=now() WHERE p.id=s.broker_id AND p.archived_at IS NULL
  AND NOT EXISTS(SELECT 1 FROM public.user_roles ur WHERE ur.user_id=p.id AND ur.role='super_admin')
  AND EXISTS(SELECT 1 FROM public.admin_broker_onboarding o WHERE o.user_id=p.id AND o.first_login_at IS NULL);
 UPDATE public.broker_wa_audit_samples SET auto_outcome='archived_no_number' WHERE id=s.id;
 INSERT INTO public.audit_logs(actor_id,action,target_table,target_id,details)
  VALUES(s.auto_actor,'system.broker_wa_auto_archived','profiles',s.broker_id::text,jsonb_build_object('reason','undelivered_no_new_number_in_yad2','result',s.result,'job_status',NEW.status));
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.broker_wa_auto_recheck_finish() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS broker_wa_auto_recheck_finish ON public.broker_wa_scanner_jobs;
CREATE TRIGGER broker_wa_auto_recheck_finish AFTER UPDATE OF status ON public.broker_wa_scanner_jobs
 FOR EACH ROW WHEN (NEW.verify_only AND NEW.status IN ('completed','needs_manual','cancelled') AND OLD.status IS DISTINCT FROM NEW.status)
 EXECUTE FUNCTION public.broker_wa_auto_recheck_finish();

-- 3) The button on the users page: the same automatic re-check for the chosen brokers, now.
-- A broker with no Yad2 listing to check has no way to a new number, so the card moves to the archive.
CREATE OR REPLACE FUNCTION public.start_broker_wa_auto_recheck_for(_ids uuid[])
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE b uuid; r jsonb; started int := 0; archived int := 0; busy int := 0; skipped int := 0; stamp text := to_char(now(),'YYYYMMDDHH24MISS');
BEGIN
 IF NOT public.has_role(auth.uid(),'super_admin') THEN RAISE EXCEPTION 'forbidden' USING ERRCODE='42501'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.broker_wa_scanner_settings WHERE id AND enabled AND NOT paused AND scanner_phone IS NOT NULL) THEN RETURN jsonb_build_object('ok',false,'error','scanner_not_active'); END IF;
 FOREACH b IN ARRAY (coalesce(_ids,'{}'::uuid[]))[1:200] LOOP
  r := public.broker_wa_auto_recheck(b, auth.uid(), 'manual:'||b||':'||stamp);
  IF (r->>'ok')::boolean AND r->>'job_id' IS NOT NULL THEN started := started+1;
  ELSIF r->>'error'='no_yad2_listing' THEN
   UPDATE public.profiles p SET archived_at=now() WHERE p.id=b AND p.archived_at IS NULL
    AND NOT EXISTS(SELECT 1 FROM public.user_roles ur WHERE ur.user_id=p.id AND ur.role='super_admin')
    AND EXISTS(SELECT 1 FROM public.admin_broker_onboarding o WHERE o.user_id=p.id AND o.first_login_at IS NULL);
   IF FOUND THEN archived := archived+1;
    INSERT INTO public.audit_logs(actor_id,action,target_table,target_id,details) VALUES(auth.uid(),'super_admin.broker_wa_auto_archived','profiles',b::text,jsonb_build_object('reason','undelivered_no_yad2_listing'));
   END IF;
  ELSIF r->>'error' IN ('busy','limit') THEN busy := busy+1;
  ELSE skipped := skipped+1; END IF;
 END LOOP;
 RETURN jsonb_build_object('ok',true,'started',started,'archived',archived,'busy',busy,'skipped',skipped);
END $$;
REVOKE ALL ON FUNCTION public.start_broker_wa_auto_recheck_for(uuid[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.start_broker_wa_auto_recheck_for(uuid[]) TO authenticated;

-- 4) Where each chosen broker's re-check stands, for the live line under the button.
CREATE OR REPLACE FUNCTION public.get_broker_wa_recheck_status(_ids uuid[])
RETURNS TABLE(broker_id uuid, job_status text, result text, auto_outcome text, auto_resend_status text, found_phone text, created_at timestamptz)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public AS $$
BEGIN
 IF NOT public.has_role(auth.uid(),'super_admin') THEN RAISE EXCEPTION 'forbidden' USING ERRCODE='42501'; END IF;
 RETURN QUERY SELECT DISTINCT ON (s.broker_id) s.broker_id, j.status, s.result, s.auto_outcome, s.auto_resend_status, s.found_phone, s.created_at
  FROM public.broker_wa_audit_samples s JOIN public.broker_wa_scanner_jobs j ON j.id=s.job_id
  WHERE s.broker_id = ANY(_ids) AND s.auto AND s.created_at > now()-interval '2 days'
  ORDER BY s.broker_id, s.created_at DESC;
END $$;
REVOKE ALL ON FUNCTION public.get_broker_wa_recheck_status(uuid[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_broker_wa_recheck_status(uuid[]) TO authenticated;

INSERT INTO public.deploy_migrations_applied(name) VALUES ('20261220310000_undelivered_recheck_complete') ON CONFLICT DO NOTHING;
