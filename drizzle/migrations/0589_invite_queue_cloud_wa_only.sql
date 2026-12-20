-- 1) The profile phone (often a Yad2 forwarding number) is never a WhatsApp number.
--    Remove WhatsApp numbers that were only copied from the profile phone.
WITH gone AS (
  DELETE FROM public.broker_whatsapp_contacts WHERE source_url='profile' RETURNING broker_id
)
INSERT INTO public.audit_logs(actor_id,action,target_table,target_id,details)
SELECT NULL,'system.broker_wa_profile_copy_removed','broker_whatsapp_contacts',NULL,jsonb_build_object('brokers',coalesce(jsonb_agg(broker_id),'[]'::jsonb),'count',count(*)) FROM gone;

-- 2) Personal CRM cards of brokers (in Super Admin workspaces) show the real WhatsApp number found in Yad2,
--    not a copy of the phone.
UPDATE public.leads l
   SET preferences = coalesce(l.preferences,'{}'::jsonb) || jsonb_build_object('whatsapp_number', c.whatsapp_phone)
  FROM public.profiles p
  JOIN public.broker_whatsapp_contacts c ON c.broker_id=p.id AND c.workspace_owner_id=p.id
 WHERE public.has_role(l.workspace_owner_id,'super_admin')
   AND length(regexp_replace(coalesce(p.phone,''),'\D','','g'))>=9
   AND right(regexp_replace(coalesce(l.phone_number,''),'\D','','g'),9)=right(regexp_replace(p.phone,'\D','','g'),9)
   AND coalesce(l.preferences->>'whatsapp_number','') IS DISTINCT FROM c.whatsapp_phone;

-- 3) The invitation stack runs in the cloud. A broker with no WhatsApp number found in Yad2 first waits for a Yad2 chat.
ALTER TABLE public.broker_invite_queue DROP CONSTRAINT IF EXISTS broker_invite_queue_status_check;
ALTER TABLE public.broker_invite_queue ADD CONSTRAINT broker_invite_queue_status_check
  CHECK (status IN ('queued','waiting_wa','sending','sent','failed','skipped','returned'));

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
 -- A Yad2 chat that ended without a number, or a wait of over two days: skipped, with the reason.
 UPDATE public.broker_invite_queue q SET status='skipped', error='לא נמצא מספר וואטסאפ בצ׳אט של יד2', updated_at=now()
  WHERE q.status='waiting_wa'
    AND NOT EXISTS(SELECT 1 FROM public.broker_wa_scanner_jobs j WHERE j.broker_id=q.broker_id AND j.status IN('pending_source','reading_source','ready','sending','awaiting_reply'))
    AND (q.updated_at < now()-interval '48 hours' OR EXISTS(SELECT 1 FROM public.broker_wa_scanner_jobs j WHERE j.broker_id=q.broker_id AND j.updated_at>q.updated_at));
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

CREATE OR REPLACE FUNCTION public.claim_broker_invite_queue(_channel text, _limit int)
RETURNS TABLE(id uuid, broker_id uuid, created_by uuid) LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
 IF auth.role() IS DISTINCT FROM 'service_role' THEN RAISE EXCEPTION 'forbidden' USING ERRCODE='42501'; END IF;
 -- An item stuck in sending (a stopped run) goes back; the send itself is idempotent per item.
 UPDATE public.broker_invite_queue q SET status='queued', updated_at=now() WHERE q.channel=_channel AND q.status='sending' AND q.updated_at < now()-interval '15 minutes';
 RETURN QUERY
 UPDATE public.broker_invite_queue q SET status='sending', updated_at=now()
  WHERE q.id IN (
   SELECT x.id FROM public.broker_invite_queue x
    WHERE x.channel=_channel AND x.status='queued'
      AND (_channel<>'whatsapp' OR EXISTS(SELECT 1 FROM public.broker_whatsapp_contacts c WHERE c.broker_id=x.broker_id AND c.workspace_owner_id=x.broker_id))
    ORDER BY x.created_at, x.id LIMIT greatest(1,least(_limit,50)) FOR UPDATE SKIP LOCKED)
 RETURNING q.id, q.broker_id, q.created_by;
END $$;
REVOKE ALL ON FUNCTION public.claim_broker_invite_queue(text,int) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_broker_invite_queue(text,int) TO service_role;

INSERT INTO public.deploy_migrations_applied(name) VALUES ('20261220280000_invite_queue_cloud_wa_only') ON CONFLICT DO NOTHING;
