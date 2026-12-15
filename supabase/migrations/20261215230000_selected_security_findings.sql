-- Security fixes for the selected scan findings (December 15).

-- 1. Dispute appeals: signed-out callers can never appeal.
CREATE OR REPLACE FUNCTION public.appeal_lead_dispute(_id uuid, _reason text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE d public.lead_disputes;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'not authorized'; END IF;
  SELECT * INTO d FROM public.lead_disputes WHERE id=_id FOR UPDATE;
  IF d.id IS NULL THEN RAISE EXCEPTION 'not found'; END IF;
  IF NOT coalesce(public.can_access_workspace_owner(d.workspace_owner_id) OR d.affiliate_id = auth.uid(), false) THEN RAISE EXCEPTION 'not authorized'; END IF;
  IF d.status NOT IN ('upheld','rejected') OR d.appeal_deadline < now() THEN RAISE EXCEPTION 'appeal not available'; END IF;
  IF nullif(trim(coalesce(_reason,'')),'') IS NULL THEN RAISE EXCEPTION 'reason required'; END IF;
  UPDATE public.lead_disputes SET status='appealed', appealed_by=auth.uid(), appeal_reason=left(_reason,2000), appealed_at=now(), updated_at=now() WHERE id=_id;
  PERFORM public.dispute_audit('dispute_appealed', _id, jsonb_build_object('reason', _reason));
  RETURN jsonb_build_object('ok', true);
END $function$;
REVOKE EXECUTE ON FUNCTION public.appeal_lead_dispute(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.appeal_lead_dispute(uuid, text) TO authenticated, service_role;

-- 2. Partner conversation access: only links created by the server for a lead of the same office count.
CREATE OR REPLACE FUNCTION public.affiliate_can_access_lead(_lead_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT _lead_id IS NOT NULL AND auth.uid() IS NOT NULL AND EXISTS (
    SELECT 1 FROM public.leads l
    WHERE l.id = _lead_id AND (
      EXISTS (SELECT 1 FROM public.affiliate_conversation_access a
              WHERE a.lead_id = l.id AND a.affiliate_user_id = auth.uid()
                AND a.workspace_owner_id = l.workspace_owner_id)
      OR EXISTS (SELECT 1 FROM public.affiliate_lead_submissions s
              WHERE s.lead_id = l.id AND s.affiliate_id = auth.uid()
                AND s.broker_id = l.workspace_owner_id)
    )
  )
$function$;

-- Partners can no longer attach a client record to their own submission; only the server links one.
DROP POLICY IF EXISTS "affiliates create own submissions" ON public.affiliate_lead_submissions;
CREATE POLICY "affiliates create own submissions" ON public.affiliate_lead_submissions
  FOR INSERT TO authenticated
  WITH CHECK (
    affiliate_id = (SELECT auth.uid())
    AND lead_id IS NULL
    AND status = 'submitted' AND settlement_status = 'unsettled' AND earned_amount = 0
    AND verified_at IS NULL AND closed_at IS NULL
    AND EXISTS (SELECT 1 FROM public.listings l
                WHERE l.id = affiliate_lead_submissions.listing_id
                  AND l.user_id = affiliate_lead_submissions.broker_id
                  AND l.affiliate_enabled = true)
  );

CREATE OR REPLACE FUNCTION public.get_affiliate_chats()
 RETURNS TABLE(lead_id uuid, full_name text, phone_number text, profile_picture_url text, city text, ai_autopilot boolean, last_message text, last_message_at timestamp with time zone, last_direction text, last_channel text, message_count bigint)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  WITH accessible AS (
    SELECT DISTINCT x.lead_id FROM (
      SELECT a.lead_id FROM public.affiliate_conversation_access a WHERE a.affiliate_user_id = auth.uid()
      UNION
      SELECT s.lead_id FROM public.affiliate_lead_submissions s WHERE s.affiliate_id = auth.uid()
    ) x WHERE x.lead_id IS NOT NULL AND public.affiliate_can_access_lead(x.lead_id)
  )
  SELECT l.id, l.full_name, l.phone_number, l.profile_picture_url, l.city,
         COALESCE(l.ai_autopilot, false),
         lm.content, lm.created_at, lm.direction, lm.channel,
         COALESCE(mc.cnt, 0)
  FROM accessible acc
  JOIN public.leads l ON l.id = acc.lead_id
  LEFT JOIN LATERAL (
    SELECT m.content, m.created_at, m.direction, m.channel
    FROM public.messages m WHERE m.lead_id = l.id
    ORDER BY m.created_at DESC LIMIT 1
  ) lm ON true
  LEFT JOIN LATERAL (
    SELECT count(*) AS cnt FROM public.messages m WHERE m.lead_id = l.id
  ) mc ON true
  ORDER BY COALESCE(lm.created_at, l.created_at) DESC
  LIMIT 200
$function$;

CREATE OR REPLACE FUNCTION public.get_affiliate_contacts()
 RETURNS TABLE(lead_id uuid, full_name text, phone_number text, email text, city text, neighborhood text, deal_type text, lead_stage text, status text, profile_picture_url text, last_interaction_at timestamp with time zone, created_at timestamp with time zone, submission_status text, earned_amount numeric, settlement_status text, listing_id uuid, message_count bigint)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
 WITH accessible AS (SELECT DISTINCT x.lead_id FROM (SELECT a.lead_id FROM public.affiliate_conversation_access a WHERE a.affiliate_user_id=auth.uid() UNION SELECT s.lead_id FROM public.affiliate_lead_submissions s WHERE s.affiliate_id=auth.uid()) x WHERE x.lead_id IS NOT NULL AND public.affiliate_can_access_lead(x.lead_id))
 SELECT l.id,l.full_name,l.phone_number,l.email,l.city,l.neighborhood,l.deal_type,
 CASE WHEN public.partner_can_view_closing(auth.uid()) THEN l.lead_stage ELSE NULL END,
 CASE WHEN public.partner_can_view_closing(auth.uid()) THEN l.status ELSE NULL END,
 l.profile_picture_url,l.last_interaction_at,l.created_at,
 CASE WHEN NOT public.partner_can_view_closing(auth.uid()) AND sub.status='closed' THEN 'verified' ELSE sub.status END,
 CASE WHEN public.partner_can_view_closing(auth.uid()) THEN sub.earned_amount ELSE CASE WHEN sub.status='rejected' THEN 0 ELSE coalesce(sub.tier1_amount,0)+CASE WHEN sub.status IN ('verified','closed') THEN coalesce(sub.tier2_amount,0) ELSE 0 END END END,
 sub.settlement_status,sub.listing_id,coalesce(mc.cnt,0)
 FROM accessible acc JOIN public.leads l ON l.id=acc.lead_id
 LEFT JOIN LATERAL (SELECT s.* FROM public.affiliate_lead_submissions s WHERE s.lead_id=l.id AND s.affiliate_id=auth.uid() ORDER BY s.created_at DESC LIMIT 1) sub ON true
 LEFT JOIN LATERAL (SELECT count(*) cnt FROM public.messages m WHERE m.lead_id=l.id) mc ON true
 ORDER BY coalesce(l.last_interaction_at,l.created_at) DESC LIMIT 300
$function$;

-- 3. Call and chat history: a call row grants a partner access only when the office itself recorded it.
CREATE OR REPLACE FUNCTION public.get_lead_enrichment(_lead_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  allowed boolean;
  result jsonb;
BEGIN
  IF auth.uid() IS NULL THEN
    RETURN jsonb_build_object('error','unauthorized');
  END IF;

  SELECT EXISTS (
    SELECT 1 FROM public.leads l
    WHERE l.id = _lead_id AND l.workspace_owner_id = auth.uid()
  ) OR EXISTS (
    SELECT 1 FROM public.call_records cr
    JOIN public.leads l ON l.id = cr.lead_id
    WHERE cr.lead_id = _lead_id
      AND cr.metadata->>'affiliate_id' = auth.uid()::text
      AND cr.user_id = l.workspace_owner_id
      AND cr.user_id <> auth.uid()
  ) OR public.affiliate_can_access_lead(_lead_id) INTO allowed;

  IF NOT coalesce(allowed, false) THEN
    RETURN jsonb_build_object('error','forbidden');
  END IF;

  SELECT jsonb_build_object(
    'lead_id', _lead_id,
    'whatsapp_transcript', COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
               'at', m.created_at,
               'from', m.sender_type,
               'channel', m.platform,
               'text', m.content
             ) ORDER BY m.created_at)
      FROM public.messages m
      WHERE m.lead_id = _lead_id
    ), '[]'::jsonb),
    'calls', COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
               'at', cr.created_at,
               'status', cr.status,
               'duration_seconds', cr.duration_seconds,
               'recording_url', cr.recording_url,
               'transcript', cr.transcript_text,
               'summary', cr.summary,
               'failure_reason', cr.callback_reason
             ) ORDER BY cr.created_at DESC)
      FROM public.call_records cr
      JOIN public.leads l ON l.id = cr.lead_id
      WHERE cr.lead_id = _lead_id AND cr.user_id = l.workspace_owner_id
    ), '[]'::jsonb)
  ) INTO result;

  RETURN result;
END;
$function$;

-- 4. Inquiry rewards.
CREATE OR REPLACE FUNCTION public.charge_lead_commission(_listing_id uuid, _tier integer, _affiliate_id uuid DEFAULT NULL::uuid, _reference_id uuid DEFAULT NULL::uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
 l public.listings; ld public.leads; s public.listing_inquiry_states; c public.listing_lead_charges; snap public.listing_reward_snapshots;
 v_owner uuid; v_base numeric; v_gross numeric; v_extra integer := 0; v_delta numeric; v_net numeric; v_balance numeric; v_questions jsonb;
BEGIN
 -- brokers_only_no_charge: broker SaaS mode never charges per-lead fees.
 IF EXISTS(SELECT 1 FROM public.platform_system_settings WHERE platform_mode='brokers_only') THEN RETURN jsonb_build_object('ok',true,'charged',0,'brokers_only',true); END IF;
 IF _reference_id IS NULL OR _tier NOT IN (1,2,3) THEN RETURN jsonb_build_object('ok',false,'error','invalid_inquiry'); END IF;
 SELECT * INTO l FROM public.listings WHERE id=_listing_id;
 IF l.id IS NULL OR NOT (coalesce(l.is_published,false) OR coalesce(l.affiliate_enabled,false)) THEN RETURN jsonb_build_object('ok',false,'error','listing_not_available'); END IF;
 v_owner:=coalesce(l.workspace_owner_id,l.user_id);
 SELECT * INTO ld FROM public.leads WHERE id=_reference_id AND workspace_owner_id=v_owner;
 IF ld.id IS NULL OR coalesce(ld.phone_number,'') !~ '^972[0-9]{8,9}$' THEN RETURN jsonb_build_object('ok',false,'error','identity_missing'); END IF;
 IF _affiliate_id IS NOT NULL AND public.is_user_banned(_affiliate_id) THEN RETURN jsonb_build_object('ok',true,'charged',0,'partner_suspended',true); END IF;
 IF public.inquiry_is_suspicious(ld.phone_number) THEN RETURN jsonb_build_object('ok',true,'charged',0,'flagged',true); END IF;
 IF _affiliate_id IS NOT NULL AND (_affiliate_id = v_owner OR EXISTS(SELECT 1 FROM public.profiles p WHERE p.id=_affiliate_id AND regexp_replace(coalesce(p.phone,''),'\D','','g') IN (ld.phone_number, '0'||substr(ld.phone_number,4)))) THEN
   RETURN jsonb_build_object('ok',true,'charged',0,'flagged',true,'reason','self_referral');
 END IF;
 IF _affiliate_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public.affiliate_referrals WHERE listing_id=l.id AND affiliate_id=_affiliate_id) THEN RETURN jsonb_build_object('ok',false,'error','invalid_referral'); END IF;
 SELECT * INTO s FROM public.listing_inquiry_states WHERE listing_id=l.id AND lead_id=ld.id AND workspace_owner_id=v_owner AND nullif(trim(verified_name),'') IS NOT NULL AND (_tier=1 OR channel=CASE _tier WHEN 2 THEN 'whatsapp' ELSE 'phone' END) ORDER BY updated_at DESC LIMIT 1;
 IF s.lead_id IS NULL THEN RETURN jsonb_build_object('ok',false,'error','identity_unverified'); END IF;
 -- Partner rewards need proof that the inquirer controls the phone: a completed code challenge,
 -- inbound WhatsApp messages or a provider call transcript. A typed name alone never pays a partner.
 IF _affiliate_id IS NOT NULL AND coalesce(s.evidence_source,'') NOT IN ('verified_phone_challenge','verified_provider_transcript','stored_inbound_messages') THEN RETURN jsonb_build_object('ok',true,'charged',0,'identity_unverified',true); END IF;
 -- Partner-referred inquiries use the reward terms frozen when the partner picked the listing.
 IF _affiliate_id IS NOT NULL THEN SELECT * INTO snap FROM public.listing_reward_snapshots WHERE listing_id=l.id AND affiliate_id=_affiliate_id AND workspace_owner_id=v_owner; IF snap.id IS NULL THEN RETURN jsonb_build_object('ok',false,'error','locked_reward_terms_unavailable'); END IF; END IF;
 IF snap.id IS NOT NULL THEN
  v_base:=CASE _tier WHEN 1 THEN snap.tier1_amount WHEN 2 THEN snap.tier2_amount ELSE snap.tier3_amount END;
 ELSE
  v_base:=CASE _tier WHEN 1 THEN coalesce(l.affiliate_tier1_amount,0) WHEN 2 THEN coalesce(l.affiliate_tier2_amount,0) ELSE coalesce(l.affiliate_tier3_amount,0) END;
 END IF;
 IF v_base<=0 THEN RETURN jsonb_build_object('ok',true,'charged',0,'inactive',true); END IF;
 IF _tier IN(2,3) THEN
  v_questions:=CASE _tier WHEN 2 THEN coalesce(l.contact_options->'questions','[]') ELSE coalesce(l.contact_options->'questions_phone',l.contact_options->'questions','[]') END;
  IF jsonb_typeof(v_questions)<>'array' OR jsonb_array_length(v_questions)<3 OR s.questions IS DISTINCT FROM v_questions OR jsonb_array_length(s.answers)<>jsonb_array_length(v_questions) OR EXISTS(SELECT 1 FROM jsonb_array_elements(s.answers) a WHERE a->>'satisfactory' IS DISTINCT FROM 'true' OR nullif(trim(a->>'answer'),'') IS NULL) THEN RETURN jsonb_build_object('ok',true,'charged',0,'pending_screening',true); END IF;
  v_extra:=greatest(jsonb_array_length(CASE WHEN snap.id IS NOT NULL THEN coalesce(CASE _tier WHEN 2 THEN snap.terms->'questions' ELSE coalesce(snap.terms->'questions_phone',snap.terms->'questions') END,'[]'::jsonb) ELSE v_questions END)-3,0);
 END IF;
 IF _tier=1 THEN IF snap.id IS NOT NULL AND jsonb_typeof(snap.terms->'form_fields')='array' THEN v_extra:=least(jsonb_array_length(snap.terms->'form_fields'),20); ELSIF snap.id IS NULL AND jsonb_typeof(l.contact_options->'form_fields')='array' THEN v_extra:=least(jsonb_array_length(l.contact_options->'form_fields'),20); END IF; END IF;
 v_gross:=v_base+v_extra*10;
 PERFORM pg_advisory_xact_lock(hashtextextended(l.id::text,32)); PERFORM pg_advisory_xact_lock(hashtextextended(l.id::text||':'||ld.id::text,31));
 SELECT * INTO c FROM public.listing_lead_charges WHERE listing_id=l.id AND lead_id=ld.id AND created_at>now()-interval '24 hours' ORDER BY tier DESC,created_at DESC LIMIT 1 FOR UPDATE;
 IF c.id IS NOT NULL AND c.tier>=_tier THEN RETURN jsonb_build_object('ok',true,'charged',0,'duplicate',true,'tier',c.tier); END IF;
 IF c.id IS NULL THEN
  INSERT INTO public.listing_lead_charges(listing_id,workspace_owner_id,affiliate_id,tier,gross,is_leftover,lead_id,extra_fields_count,extra_fee) VALUES(l.id,v_owner,_affiliate_id,_tier,v_gross,public.listing_tier_cap_reached(l.id,_tier),ld.id,v_extra,v_extra*10) RETURNING * INTO c;
  v_delta:=v_gross;
 ELSE
  IF NOT c.is_leftover AND public.listing_tier_cap_reached(l.id,_tier) THEN RETURN jsonb_build_object('ok',true,'charged',0,'tier_cap_reached',true,'tier',_tier); END IF;
  v_delta:=greatest(v_gross-c.gross,0);
  UPDATE public.listing_lead_charges SET tier=_tier,gross=greatest(gross,v_gross),extra_fields_count=greatest(extra_fields_count,v_extra),extra_fee=greatest(extra_fee,v_extra*10) WHERE id=c.id;
 END IF;
 IF c.is_leftover THEN RETURN jsonb_build_object('ok',true,'charged',0,'leftover',true,'tier',_tier); END IF;
 v_net:=greatest(round((c.gross+CASE WHEN c.tier<_tier THEN v_delta ELSE 0 END)*0.8)-CASE WHEN c.tier<_tier THEN round(c.gross*0.8) ELSE 0 END,0);
 IF v_delta>0 THEN
  v_balance:=public.add_credit(v_owner,-v_delta,'affiliate_lead_charge',ld.id,'עמלת פנייה · סוג '||_tier::text);
  IF c.affiliate_id IS NOT NULL AND v_net>0 THEN PERFORM public.add_credit(c.affiliate_id,v_net,'affiliate_lead_reward',ld.id,'תגמול פנייה · סוג '||_tier::text); END IF;
 END IF;
 RETURN jsonb_build_object('ok',true,'charged',v_delta,'tier',_tier,'extra_questions',v_extra,'balance',v_balance,'snapshot_id',snap.id);
END; $function$;

-- 5. Sign-in codes: every guess is counted atomically before the code is compared.
CREATE OR REPLACE FUNCTION public.claim_whatsapp_login_attempt(_id uuid, _max integer)
 RETURNS integer
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  UPDATE public.whatsapp_login_otps
     SET attempts = attempts + 1
   WHERE id = _id AND consumed_at IS NULL AND expires_at > now() AND attempts < _max
  RETURNING attempts
$function$;
REVOKE EXECUTE ON FUNCTION public.claim_whatsapp_login_attempt(uuid, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_whatsapp_login_attempt(uuid, integer) TO service_role;

-- 6. Public demo edits: readable only for the recognised public demo workspaces.
DROP POLICY IF EXISTS demo_rows_read ON public.demo_workspace_rows;
CREATE POLICY demo_rows_read ON public.demo_workspace_rows
  FOR SELECT TO anon, authenticated
  USING (demo_role IN ('broker','developer','marketing','owner','buyer','affiliate'));

-- 7. Platform service credentials: Super Admin only.
DROP POLICY IF EXISTS "Admins can read api_configs" ON public.api_configs;
DROP POLICY IF EXISTS "Admins can insert api_configs" ON public.api_configs;
DROP POLICY IF EXISTS "Admins can update api_configs" ON public.api_configs;
DROP POLICY IF EXISTS "Admins can delete api_configs" ON public.api_configs;
CREATE POLICY "Super admins read api_configs" ON public.api_configs FOR SELECT TO authenticated
  USING ((SELECT public.has_role((SELECT auth.uid()), 'super_admin'::app_role)));
CREATE POLICY "Super admins insert api_configs" ON public.api_configs FOR INSERT TO authenticated
  WITH CHECK ((SELECT public.has_role((SELECT auth.uid()), 'super_admin'::app_role)));
CREATE POLICY "Super admins update api_configs" ON public.api_configs FOR UPDATE TO authenticated
  USING ((SELECT public.has_role((SELECT auth.uid()), 'super_admin'::app_role)))
  WITH CHECK ((SELECT public.has_role((SELECT auth.uid()), 'super_admin'::app_role)));
CREATE POLICY "Super admins delete api_configs" ON public.api_configs FOR DELETE TO authenticated
  USING ((SELECT public.has_role((SELECT auth.uid()), 'super_admin'::app_role)));
