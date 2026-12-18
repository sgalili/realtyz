-- Audit of saved broker WhatsApp numbers, plus a verify-only sample re-check through the dedicated scanner line.
ALTER TABLE public.broker_wa_scanner_jobs ADD COLUMN IF NOT EXISTS verify_only boolean NOT NULL DEFAULT false;

CREATE TABLE IF NOT EXISTS public.broker_wa_audit_samples (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  run_id uuid NOT NULL,
  broker_id uuid NOT NULL,
  saved_phone text NOT NULL,
  saved_source text NOT NULL,
  job_id uuid NOT NULL REFERENCES public.broker_wa_scanner_jobs(id) ON DELETE CASCADE,
  found_phone text,
  reply_text text,
  name_ok boolean,
  result text CHECK (result IN ('match','mismatch','no_phone')),
  created_at timestamptz NOT NULL DEFAULT now(),
  checked_at timestamptz,
  UNIQUE(job_id)
);
ALTER TABLE public.broker_wa_audit_samples ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS wa_audit_samples_super_admin_read ON public.broker_wa_audit_samples;
CREATE POLICY wa_audit_samples_super_admin_read ON public.broker_wa_audit_samples FOR SELECT TO authenticated USING (public.has_role(auth.uid(),'super_admin'));
CREATE INDEX IF NOT EXISTS wa_audit_samples_run ON public.broker_wa_audit_samples(run_id, created_at DESC);

-- A verify-only job re-asks Yad2 for a broker whose number is already saved: skip the "contact already saved" guard for it only.
DO $$ DECLARE fn text; guard constant text := 'EXISTS(SELECT 1 FROM public.broker_whatsapp_contacts WHERE broker_id=j.broker_id)'; BEGIN
 fn := pg_get_functiondef('public.claim_broker_wa_scanner_source()'::regprocedure);
 IF position('NOT j.verify_only' in fn)=0 THEN
  IF position(guard in fn)=0 THEN RAISE EXCEPTION 'unexpected_claim_definition'; END IF;
  EXECUTE replace(fn, guard, '(NOT j.verify_only AND '||guard||')');
 END IF;
 fn := pg_get_functiondef('public.reserve_broker_wa_scanner_send(text,text,integer)'::regprocedure);
 IF position('NOT j.verify_only' in fn)=0 AND position(guard in fn)>0 THEN
  EXECUTE replace(fn, guard, '(NOT j.verify_only AND '||guard||')');
 END IF;
 -- A verify-only reply records the result and never inserts or deletes saved numbers.
 fn := pg_get_functiondef('public.complete_broker_wa_scanner_reply(uuid,uuid,text,text)'::regprocedure);
 IF position('verify_only_recorded' in fn)=0 THEN
  IF position('''deferred_while_paused''); END IF;' in fn)=0 THEN RAISE EXCEPTION 'unexpected_complete_definition'; END IF;
  EXECUTE replace(fn, '''deferred_while_paused''); END IF;', '''deferred_while_paused''); END IF;
 IF j.verify_only THEN
  UPDATE public.broker_wa_audit_samples SET found_phone=_phone, reply_text=left(e.reply_text,2000),
    name_ok=public.scanner_reply_names_broker_flexible(e.reply_text,j.broker_id),
    result=CASE WHEN _phone IS NULL THEN ''no_phone'' WHEN _phone=saved_phone THEN ''match'' ELSE ''mismatch'' END, checked_at=now()
   WHERE job_id=j.id;
  UPDATE public.broker_wa_scanner_jobs SET status=''completed'',last_error=''verify_only'',completed_at=now(),updated_at=now() WHERE id=j.id;
  UPDATE public.broker_wa_scanner_events SET status=''completed'',reason=''verify_only_recorded'',job_id=j.id,workspace_owner_id=j.workspace_owner_id WHERE id=e.id;
  RETURN jsonb_build_object(''ok'',true,''status'',''verify_only'');
 END IF;');
 END IF;
END $$;

-- Step 1: audit every saved number against the Yad2 reply that produced it.
CREATE OR REPLACE FUNCTION public.audit_broker_whatsapp_contacts()
RETURNS TABLE(broker_id uuid, full_name text, whatsapp_phone text, source text, discovered_at timestamptz,
  reply_text text, reply_phone text, phone_ok boolean, name_ok boolean, dup_count int, verdict text)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public AS $$
BEGIN
 IF NOT public.has_role(auth.uid(),'super_admin') THEN RAISE EXCEPTION 'forbidden' USING ERRCODE='42501'; END IF;
 RETURN QUERY
 WITH c AS (
  SELECT bc.broker_id, bc.whatsapp_phone, bc.source_url, bc.discovered_at,
   count(*) OVER (PARTITION BY bc.whatsapp_phone)::int dups
  FROM public.broker_whatsapp_contacts bc WHERE bc.workspace_owner_id=bc.broker_id
 ), r AS (
  SELECT c.*, ev.reply_text rt, ev.scanner_phone sp
  FROM c LEFT JOIN LATERAL (
   SELECT e.reply_text, j.scanner_phone FROM public.broker_wa_scanner_jobs j
   JOIN public.broker_wa_scanner_events e ON e.job_id=j.id
   WHERE j.broker_id=c.broker_id AND NOT j.verify_only AND e.status='completed'
   ORDER BY e.event_at DESC LIMIT 1) ev ON true
 )
 SELECT r.broker_id, p.full_name, r.whatsapp_phone,
  CASE WHEN r.source_url='manual' THEN 'manual' WHEN r.source_url='profile' THEN 'profile' ELSE 'yad2' END,
  r.discovered_at, left(r.rt,600),
  public.scanner_reply_phone(r.rt, ARRAY[coalesce(r.sp,'')]),
  public.scanner_reply_phone(r.rt, ARRAY[coalesce(r.sp,'')]) = r.whatsapp_phone,
  CASE WHEN r.rt IS NULL THEN NULL ELSE public.scanner_reply_names_broker_flexible(r.rt, r.broker_id) END,
  r.dups,
  CASE
   WHEN r.source_url='manual' THEN 'manual'
   WHEN r.source_url='profile' THEN 'profile'
   WHEN r.dups>1 THEN 'duplicate'
   WHEN r.rt IS NULL THEN 'no_reply'
   WHEN public.scanner_reply_phone(r.rt, ARRAY[coalesce(r.sp,'')]) IS DISTINCT FROM r.whatsapp_phone THEN 'mismatch'
   WHEN public.scanner_reply_names_broker_flexible(r.rt, r.broker_id) THEN 'ok'
   ELSE 'review'
  END
 FROM r LEFT JOIN public.profiles p ON p.id=r.broker_id
 ORDER BY 11, p.full_name;
END $$;
REVOKE ALL ON FUNCTION public.audit_broker_whatsapp_contacts() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.audit_broker_whatsapp_contacts() TO authenticated;

-- Step 2: re-ask Yad2 for a random sample, through the dedicated scanner line only (same send path as discovery).
CREATE OR REPLACE FUNCTION public.start_broker_wa_audit_sample(_count int DEFAULT 30)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE me uuid := auth.uid(); run uuid := gen_random_uuid(); r record; jid uuid; n int := 0;
BEGIN
 IF NOT public.has_role(me,'super_admin') OR EXISTS(SELECT 1 FROM public.demo_view_accounts WHERE user_id=me) THEN RAISE EXCEPTION 'forbidden' USING ERRCODE='42501'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.broker_wa_scanner_settings WHERE id AND enabled AND NOT paused AND scanner_phone IS NOT NULL) THEN
  RETURN jsonb_build_object('ok',false,'error','scanner_not_active');
 END IF;
 IF EXISTS(SELECT 1 FROM public.broker_wa_scanner_jobs WHERE verify_only AND status IN('pending_source','reading_source','ready','sending','awaiting_reply')) THEN
  RETURN jsonb_build_object('ok',false,'error','sample_running');
 END IF;
 FOR r IN
  SELECT bc.broker_id, bc.whatsapp_phone, bc.source_url, l.id listing_id, l.source_url listing_url
  FROM public.broker_whatsapp_contacts bc
  CROSS JOIN LATERAL (
   SELECT li.id, li.source_url FROM public.listings li
   WHERE li.user_id=bc.broker_id AND li.workspace_owner_id=bc.broker_id AND li.source='yad2'
     AND li.source_url ~ '^https://www\.yad2\.co\.il/realestate/item/[a-zA-Z0-9]+(\?.*)?$'
     AND NOT EXISTS(SELECT 1 FROM public.broker_wa_scanner_jobs x WHERE x.broker_id=bc.broker_id AND x.listing_id=li.id)
   ORDER BY li.created_at DESC LIMIT 1) l
  WHERE bc.workspace_owner_id=bc.broker_id AND bc.source_url ~ '^https://www\.yad2\.co\.il/'
    AND NOT EXISTS(SELECT 1 FROM public.broker_wa_scanner_jobs a WHERE a.broker_id=bc.broker_id AND a.status IN('pending_source','reading_source','ready','sending','awaiting_reply'))
    AND public.scanner_broker_eligible(bc.broker_id, l.id, me, l.source_url)
  ORDER BY random() LIMIT least(greatest(coalesce(_count,30),1),50)
 LOOP
  INSERT INTO public.broker_wa_scanner_jobs(broker_id,workspace_owner_id,listing_id,source_url,created_by,consent_at,verify_only)
   VALUES(r.broker_id,r.broker_id,r.listing_id,r.listing_url,me,now(),true) ON CONFLICT DO NOTHING RETURNING id INTO jid;
  IF jid IS NOT NULL THEN
   INSERT INTO public.broker_wa_audit_samples(run_id,broker_id,saved_phone,saved_source,job_id) VALUES(run,r.broker_id,r.whatsapp_phone,r.source_url,jid);
   n := n+1;
  END IF;
  jid := NULL;
 END LOOP;
 INSERT INTO public.audit_logs(actor_id,action,target_table,target_id,details) VALUES(me,'super_admin.broker_wa_audit_sample','broker_wa_audit_samples',run::text,jsonb_build_object('count',n));
 RETURN jsonb_build_object('ok',true,'run_id',run,'count',n);
END $$;
REVOKE ALL ON FUNCTION public.start_broker_wa_audit_sample(int) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.start_broker_wa_audit_sample(int) TO authenticated;

-- Results of the latest sample run, with the live job status for rows still waiting.
CREATE OR REPLACE FUNCTION public.get_broker_wa_audit_sample()
RETURNS TABLE(broker_id uuid, full_name text, saved_phone text, found_phone text, result text, name_ok boolean,
  job_status text, reply_text text, created_at timestamptz, checked_at timestamptz)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public AS $$
DECLARE run uuid;
BEGIN
 IF NOT public.has_role(auth.uid(),'super_admin') THEN RAISE EXCEPTION 'forbidden' USING ERRCODE='42501'; END IF;
 SELECT s.run_id INTO run FROM public.broker_wa_audit_samples s ORDER BY s.created_at DESC LIMIT 1;
 RETURN QUERY SELECT s.broker_id, p.full_name, s.saved_phone, s.found_phone, s.result, s.name_ok, j.status, left(s.reply_text,600), s.created_at, s.checked_at
  FROM public.broker_wa_audit_samples s JOIN public.broker_wa_scanner_jobs j ON j.id=s.job_id LEFT JOIN public.profiles p ON p.id=s.broker_id
  WHERE s.run_id=run ORDER BY s.checked_at DESC NULLS LAST, p.full_name;
END $$;
REVOKE ALL ON FUNCTION public.get_broker_wa_audit_sample() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_broker_wa_audit_sample() TO authenticated;

INSERT INTO public.deploy_migrations_applied(name) VALUES ('20261218235000_broker_wa_audit') ON CONFLICT DO NOTHING;
