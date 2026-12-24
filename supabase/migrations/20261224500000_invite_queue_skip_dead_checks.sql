-- Invitations waiting for a WhatsApp number whose Yad2 check already ended without one leave the queue at once.
CREATE OR REPLACE FUNCTION public.prepare_broker_invite_queue()
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE r record; l record; top bigint; jid uuid; opened int := 0; ready int := 0; skipped int := 0;
  scanner_on boolean := EXISTS(SELECT 1 FROM public.broker_wa_scanner_settings WHERE id AND enabled AND NOT paused AND scanner_phone IS NOT NULL);
BEGIN
 IF auth.role() IS DISTINCT FROM 'service_role' THEN RAISE EXCEPTION 'forbidden' USING ERRCODE='42501'; END IF;
 -- Waiting brokers whose number was found go back to the send line.
 UPDATE public.broker_invite_queue q SET status='queued', error=NULL, updated_at=now()
  WHERE q.status='waiting_wa' AND EXISTS(SELECT 1 FROM public.broker_whatsapp_contacts c WHERE c.broker_id=q.broker_id AND c.workspace_owner_id=q.broker_id);
 GET DIAGNOSTICS ready = ROW_COUNT;
 -- A Yad2 chat that ended without a number (now or in an earlier check), or a wait of over two days: skipped, with the reason, so it never sits as stuck.
 UPDATE public.broker_invite_queue q SET status='skipped', error='לא נמצא מספר וואטסאפ בצ׳אט של יד2', updated_at=now()
  WHERE q.status='waiting_wa'
    AND NOT EXISTS(SELECT 1 FROM public.broker_wa_scanner_jobs j WHERE j.broker_id=q.broker_id AND j.status IN('pending_source','reading_source','ready','sending','awaiting_reply'))
    AND (q.updated_at < now()-interval '48 hours' OR EXISTS(SELECT 1 FROM public.broker_wa_scanner_jobs j WHERE j.broker_id=q.broker_id AND (j.updated_at>q.updated_at OR j.status='needs_manual')));
 -- Queued brokers with no WhatsApp number: open a Yad2 chat first (top priority).
 FOR r IN SELECT q.id, q.broker_id, q.created_by FROM public.broker_invite_queue q
           WHERE q.channel='whatsapp' AND q.status='queued'
             AND NOT EXISTS(SELECT 1 FROM public.broker_whatsapp_contacts c WHERE c.broker_id=q.broker_id AND c.workspace_owner_id=q.broker_id)
           ORDER BY q.created_at LIMIT 100 LOOP
  IF EXISTS(SELECT 1 FROM public.broker_wa_scanner_jobs j WHERE j.broker_id=r.broker_id AND j.status IN('pending_source','reading_source','ready','sending','awaiting_reply')) THEN
   UPDATE public.broker_invite_queue SET status='waiting_wa', error=NULL, updated_at=now() WHERE id=r.id; opened := opened+1; CONTINUE;
  END IF;
  SELECT li.id, li.source_url INTO l FROM public.listings li
   WHERE li.user_id=r.broker_id AND li.workspace_owner_id=r.broker_id AND li.source='yad2'
     AND li.source_url ~ '^https://www\.yad2\.co\.il/realestate/item/[a-zA-Z0-9]+(\?.*)?$'
   ORDER BY li.created_at DESC LIMIT 1;
  IF NOT scanner_on OR l.id IS NULL OR NOT public.scanner_broker_eligible(r.broker_id, l.id, r.created_by, l.source_url) THEN
   UPDATE public.broker_invite_queue SET status='skipped', error=CASE WHEN NOT scanner_on THEN 'אין מספר וואטסאפ מאומת וקו הסריקה כבוי' ELSE 'אין מספר וואטסאפ מאומת ואין מודעה ביד2 לבדיקה' END, updated_at=now() WHERE id=r.id;
   skipped := skipped+1; CONTINUE;
  END IF;
  SELECT coalesce(max(queue_priority),0)+1 INTO top FROM public.broker_wa_scanner_jobs WHERE status IN('pending_source','reading_source','ready');
  jid := NULL;
  INSERT INTO public.broker_wa_scanner_jobs(broker_id,workspace_owner_id,listing_id,source_url,created_by,consent_at,created_at,next_source_at,queue_priority)
   VALUES(r.broker_id,r.broker_id,l.id,l.source_url,r.created_by,now(),now(),now(),top) ON CONFLICT DO NOTHING RETURNING id INTO jid;
  UPDATE public.broker_invite_queue SET status='waiting_wa', error=NULL, updated_at=now() WHERE id=r.id;
  opened := opened+1;
 END LOOP;
 RETURN jsonb_build_object('ready',ready,'waiting',opened,'skipped',skipped);
END $$;
REVOKE ALL ON FUNCTION public.prepare_broker_invite_queue() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.prepare_broker_invite_queue() TO service_role;

-- The ones stuck right now.
UPDATE public.broker_invite_queue q SET status='skipped', error='לא נמצא מספר וואטסאפ בצ׳אט של יד2', updated_at=now()
 WHERE q.status='waiting_wa'
   AND NOT EXISTS(SELECT 1 FROM public.broker_wa_scanner_jobs j WHERE j.broker_id=q.broker_id AND j.status IN('pending_source','reading_source','ready','sending','awaiting_reply'));

INSERT INTO public.deploy_migrations_applied(name) VALUES ('20261224500000_invite_queue_skip_dead_checks') ON CONFLICT DO NOTHING;
