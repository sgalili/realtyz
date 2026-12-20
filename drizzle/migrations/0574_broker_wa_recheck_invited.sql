-- Re-check against Yad2 the last N brokers invited on WhatsApp who have not signed in yet.
-- When Yad2 gives a different number (the verify reply replaces it, fixed_at), the broker goes back
-- to the waiting list: the earlier invitation is cleared as if it never happened, so the stack can invite the new number.

ALTER TABLE public.broker_wa_audit_samples ADD COLUMN IF NOT EXISTS reset_invite boolean NOT NULL DEFAULT false;
ALTER TABLE public.broker_wa_audit_samples ADD COLUMN IF NOT EXISTS invite_reset_at timestamptz;

-- A verify only check may read a listing that an earlier job already used (scan jobs stay one per listing).
ALTER TABLE public.broker_wa_scanner_jobs DROP CONSTRAINT IF EXISTS broker_wa_scanner_jobs_broker_id_listing_id_key;
CREATE UNIQUE INDEX IF NOT EXISTS scanner_one_scan_per_listing ON public.broker_wa_scanner_jobs(broker_id, listing_id) WHERE NOT verify_only;

CREATE OR REPLACE FUNCTION public.start_broker_wa_recheck_invited(_count int DEFAULT 30)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE me uuid := auth.uid(); run uuid := gen_random_uuid(); r record; jid uuid; n int := 0; busy int := 0; unusable int := 0;
  want int := least(greatest(coalesce(_count,30),1),100);
BEGIN
 IF NOT public.has_role(me,'super_admin') OR EXISTS(SELECT 1 FROM public.demo_view_accounts WHERE user_id=me) THEN RAISE EXCEPTION 'forbidden' USING ERRCODE='42501'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.broker_wa_scanner_settings WHERE id AND enabled AND NOT paused AND scanner_phone IS NOT NULL) THEN
  RETURN jsonb_build_object('ok',false,'error','scanner_not_active');
 END IF;
 FOR r IN
  WITH invited AS (
   SELECT broker_id, max(at) at FROM (
    SELECT s.broker_id, s.created_at at FROM public.broker_invitation_sends s WHERE s.status='sent'
    UNION ALL
    SELECT q.broker_id, q.updated_at FROM public.broker_invite_queue q WHERE q.channel='whatsapp' AND q.status='sent'
   ) x GROUP BY broker_id)
  SELECT i.broker_id, i.at, bc.whatsapp_phone, bc.source_url contact_source, l.id listing_id, l.source_url listing_url
  FROM invited i
  JOIN public.admin_broker_onboarding o ON o.user_id=i.broker_id AND o.first_login_at IS NULL AND (o.invited_at IS NOT NULL OR o.first_invitation_at IS NOT NULL)
  JOIN public.broker_whatsapp_contacts bc ON bc.broker_id=i.broker_id AND bc.workspace_owner_id=i.broker_id
  LEFT JOIN LATERAL (
   SELECT li.id, li.source_url FROM public.listings li
   WHERE li.user_id=i.broker_id AND li.workspace_owner_id=i.broker_id AND li.source='yad2'
     AND li.source_url ~ '^https://www\.yad2\.co\.il/realestate/item/[a-zA-Z0-9]+(\?.*)?$'
   -- An unused listing first, then the newest one.
   ORDER BY EXISTS(SELECT 1 FROM public.broker_wa_scanner_jobs x WHERE x.broker_id=i.broker_id AND x.listing_id=li.id), li.created_at DESC LIMIT 1) l ON true
  ORDER BY i.at DESC
  LIMIT want
 LOOP
  IF EXISTS(SELECT 1 FROM public.broker_wa_scanner_jobs a WHERE a.broker_id=r.broker_id AND a.status IN('pending_source','reading_source','ready','sending','awaiting_reply')) THEN
   busy := busy+1; CONTINUE;
  END IF;
  IF r.listing_id IS NULL OR NOT public.scanner_broker_eligible(r.broker_id, r.listing_id, me, r.listing_url) THEN
   unusable := unusable+1; CONTINUE;
  END IF;
  INSERT INTO public.broker_wa_scanner_jobs(broker_id,workspace_owner_id,listing_id,source_url,created_by,consent_at,verify_only,created_at,next_source_at)
   VALUES(r.broker_id,r.broker_id,r.listing_id,r.listing_url,me,now(),true,now()+make_interval(secs=>n*0.001),now()) ON CONFLICT DO NOTHING RETURNING id INTO jid;
  IF jid IS NOT NULL THEN
   INSERT INTO public.broker_wa_audit_samples(run_id,broker_id,saved_phone,saved_source,job_id,created_at,reset_invite)
    VALUES(run,r.broker_id,r.whatsapp_phone,coalesce(r.contact_source,'yad2'),jid,now()+make_interval(secs=>n*0.001),true);
   n := n+1;
  ELSE busy := busy+1;
  END IF;
  jid := NULL;
 END LOOP;
 INSERT INTO public.audit_logs(actor_id,action,target_table,target_id,details)
  VALUES(me,'super_admin.broker_wa_recheck_invited','broker_wa_audit_samples',run::text,jsonb_build_object('count',n,'asked',want,'busy',busy,'unusable',unusable));
 RETURN jsonb_build_object('ok',true,'run_id',run,'count',n,'asked',want,'busy',busy,'unusable',unusable);
END $$;
REVOKE ALL ON FUNCTION public.start_broker_wa_recheck_invited(int) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.start_broker_wa_recheck_invited(int) TO authenticated;

-- The number was replaced by Yad2's: clear the invitation that went to the old number, back to the waiting list.
CREATE OR REPLACE FUNCTION public.broker_wa_recheck_reset_invite()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE b uuid := NEW.broker_id; o public.admin_broker_onboarding; j public.broker_outreach_journeys; started timestamptz := clock_timestamp();
BEGIN
 SELECT * INTO o FROM public.admin_broker_onboarding WHERE user_id=b FOR UPDATE;
 IF NOT FOUND OR o.first_login_at IS NOT NULL THEN RETURN NEW; END IF;
 SELECT * INTO j FROM public.broker_outreach_journeys WHERE broker_id=b FOR UPDATE;
 UPDATE public.broker_invite_queue SET status='returned',updated_at=started WHERE broker_id=b AND status<>'returned';
 UPDATE public.broker_outreach_recovery_jobs SET status='cancelled',last_error='Number replaced by Yad2 re-check',updated_at=started WHERE workspace_owner_id=b AND status NOT IN ('accepted','processing');
 UPDATE public.import_invitation_followups SET status='cancelled',queued_at=NULL,last_error='Number replaced by Yad2 re-check' WHERE user_id=b AND status NOT IN ('sent','sending');
 UPDATE public.admin_broker_onboarding SET invited_at=NULL,invitation_message_id=NULL,first_invitation_at=NULL,first_invitation_channel=NULL,invitation_clicked_at=NULL,
  invitation_link_token=gen_random_uuid(),invitation_restart_at=started,contact_status='pending_contact',contact_completed_at=NULL,contact_completed_by=NULL WHERE user_id=b;
 IF FOUND AND j.broker_id IS NOT NULL THEN
  UPDATE public.broker_outreach_journeys SET stage='prepared',outreach_message_id=NULL,outreach_channel=NULL,interested_at=NULL,call_consent_at=NULL,call_due_at=NULL,
   call_status='not_scheduled',cancel_requested_at=NULL,call_provider_id=NULL,call_provider=NULL,voice_status='not_requested',voice_message_id=NULL,last_error=NULL,updated_at=started,run_started_at=started
  WHERE broker_id=b AND opted_out_at IS NULL;
 END IF;
 NEW.invite_reset_at := started;
 INSERT INTO public.audit_logs(actor_id,action,target_table,target_id,details)
  VALUES(NULL,'super_admin.broker_wa_recheck_invite_reset','admin_broker_onboarding',b::text,jsonb_build_object('old_phone',NEW.saved_phone,'new_phone',NEW.found_phone,'previous_onboarding',to_jsonb(o),'previous_journey',to_jsonb(j),'run_started_at',started));
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.broker_wa_recheck_reset_invite() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS broker_wa_recheck_reset_invite ON public.broker_wa_audit_samples;
CREATE TRIGGER broker_wa_recheck_reset_invite BEFORE UPDATE OF fixed_at ON public.broker_wa_audit_samples
 FOR EACH ROW WHEN (NEW.reset_invite AND NEW.fixed_at IS NOT NULL AND OLD.fixed_at IS NULL AND NEW.invite_reset_at IS NULL)
 EXECUTE FUNCTION public.broker_wa_recheck_reset_invite();

-- Results now also say when the invitation was cleared.
DROP FUNCTION IF EXISTS public.get_broker_wa_audit_sample();
CREATE FUNCTION public.get_broker_wa_audit_sample()
RETURNS TABLE(broker_id uuid, full_name text, saved_phone text, found_phone text, result text, name_ok boolean,
  job_status text, reply_text text, created_at timestamptz, checked_at timestamptz, fixed_at timestamptz, invite_reset_at timestamptz)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public AS $$
DECLARE run uuid;
BEGIN
 IF NOT public.has_role(auth.uid(),'super_admin') THEN RAISE EXCEPTION 'forbidden' USING ERRCODE='42501'; END IF;
 SELECT s.run_id INTO run FROM public.broker_wa_audit_samples s ORDER BY s.created_at DESC LIMIT 1;
 RETURN QUERY SELECT s.broker_id, p.full_name, s.saved_phone, s.found_phone, s.result, s.name_ok, j.status, left(s.reply_text,600), s.created_at, s.checked_at, s.fixed_at, s.invite_reset_at
  FROM public.broker_wa_audit_samples s JOIN public.broker_wa_scanner_jobs j ON j.id=s.job_id LEFT JOIN public.profiles p ON p.id=s.broker_id
  WHERE s.run_id=run ORDER BY s.checked_at DESC NULLS LAST, p.full_name;
END $$;
REVOKE ALL ON FUNCTION public.get_broker_wa_audit_sample() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_broker_wa_audit_sample() TO authenticated;

INSERT INTO public.deploy_migrations_applied(name) VALUES ('20261220160000_broker_wa_recheck_invited') ON CONFLICT DO NOTHING;
