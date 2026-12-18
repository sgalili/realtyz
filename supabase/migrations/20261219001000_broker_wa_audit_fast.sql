-- The number audit timed out: it searched the reply events once per broker. Now one pass with DISTINCT ON, explicit types.
CREATE INDEX IF NOT EXISTS scanner_events_job_completed ON public.broker_wa_scanner_events(job_id, event_at DESC) WHERE status='completed';

CREATE OR REPLACE FUNCTION public.audit_broker_whatsapp_contacts()
RETURNS TABLE(broker_id uuid, full_name text, whatsapp_phone text, source text, discovered_at timestamptz,
  reply_text text, reply_phone text, phone_ok boolean, name_ok boolean, dup_count int, verdict text)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public SET statement_timeout='60s' AS $$
#variable_conflict use_column
BEGIN
 IF NOT public.has_role(auth.uid(),'super_admin') THEN RAISE EXCEPTION 'forbidden' USING ERRCODE='42501'; END IF;
 RETURN QUERY
 WITH ev AS (
  SELECT DISTINCT ON (j.broker_id) j.broker_id bid, e.reply_text rt, j.scanner_phone sp
  FROM public.broker_wa_scanner_jobs j JOIN public.broker_wa_scanner_events e ON e.job_id=j.id
  WHERE NOT j.verify_only AND e.status='completed'
  ORDER BY j.broker_id, e.event_at DESC NULLS LAST
 ), c AS (
  SELECT bc.broker_id bid, bc.whatsapp_phone wp, bc.source_url su, bc.discovered_at da,
   (count(*) OVER (PARTITION BY bc.whatsapp_phone))::int dups, ev.rt, ev.sp
  FROM public.broker_whatsapp_contacts bc LEFT JOIN ev ON ev.bid=bc.broker_id
  WHERE bc.workspace_owner_id=bc.broker_id
 ), x AS (
  SELECT c.*, CASE WHEN c.rt IS NULL THEN NULL ELSE public.scanner_reply_phone(c.rt, ARRAY[coalesce(c.sp,'')]) END fp,
   CASE WHEN c.rt IS NULL THEN NULL ELSE public.scanner_reply_names_broker_flexible(c.rt, c.bid) END nok
  FROM c
 )
 SELECT x.bid, p.full_name::text, x.wp::text,
  (CASE WHEN x.su='manual' THEN 'manual' WHEN x.su='profile' THEN 'profile' ELSE 'yad2' END)::text,
  x.da, left(x.rt,600)::text, x.fp::text, (x.fp = x.wp), x.nok, x.dups,
  (CASE
   WHEN x.su='manual' THEN 'manual'
   WHEN x.su='profile' THEN 'profile'
   WHEN x.dups>1 THEN 'duplicate'
   WHEN x.rt IS NULL THEN 'no_reply'
   WHEN x.fp IS DISTINCT FROM x.wp THEN 'mismatch'
   WHEN x.nok THEN 'ok'
   ELSE 'review'
  END)::text v
 FROM x LEFT JOIN public.profiles p ON p.id=x.bid
 ORDER BY v, p.full_name;
END $$;
REVOKE ALL ON FUNCTION public.audit_broker_whatsapp_contacts() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.audit_broker_whatsapp_contacts() TO authenticated;

INSERT INTO public.deploy_migrations_applied(name) VALUES ('20261219001000_broker_wa_audit_fast') ON CONFLICT DO NOTHING;
