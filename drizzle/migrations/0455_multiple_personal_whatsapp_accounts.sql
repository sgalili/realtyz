CREATE TABLE public.personal_whatsapp_accounts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  workspace_owner_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  green_api_instance_id text,
  green_api_token text,
  qr_status text NOT NULL DEFAULT 'disconnected' CHECK (qr_status IN ('disconnected','pending','connected','error')),
  qr_phone text,
  link_progress jsonb,
  personal_provision_claim uuid,
  personal_provision_until timestamptz,
  provider_subscription_id text,
  billing_cancelled_at timestamptz,
  last_checked_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (user_id = workspace_owner_id)
);
GRANT ALL ON public.personal_whatsapp_accounts TO service_role;
ALTER TABLE public.personal_whatsapp_accounts ENABLE ROW LEVEL SECURITY;
CREATE UNIQUE INDEX personal_whatsapp_accounts_instance_unique ON public.personal_whatsapp_accounts(green_api_instance_id) WHERE green_api_instance_id IS NOT NULL;
CREATE UNIQUE INDEX personal_whatsapp_accounts_phone_unique ON public.personal_whatsapp_accounts(qr_phone) WHERE qr_phone IS NOT NULL;
CREATE INDEX personal_whatsapp_accounts_owner_idx ON public.personal_whatsapp_accounts(workspace_owner_id,created_at);

ALTER TABLE public.grow_payment_orders ADD COLUMN personal_account_id uuid REFERENCES public.personal_whatsapp_accounts(id) ON DELETE SET NULL;
ALTER TABLE public.grow_payment_orders ADD COLUMN parent_order_id uuid REFERENCES public.grow_payment_orders(id) ON DELETE SET NULL;
ALTER TABLE public.grow_payment_orders ADD COLUMN provider_subscription_id text;
CREATE INDEX grow_payment_orders_personal_account_idx ON public.grow_payment_orders(personal_account_id,created_at);
ALTER TABLE public.grow_subscription_entitlements ADD COLUMN personal_account_id uuid REFERENCES public.personal_whatsapp_accounts(id) ON DELETE SET NULL;
ALTER TABLE public.grow_subscription_entitlements ADD COLUMN auto_renew boolean NOT NULL DEFAULT true;
ALTER TABLE public.grow_subscription_entitlements ADD COLUMN cancelled_at timestamptz;
CREATE INDEX grow_entitlements_personal_account_idx ON public.grow_subscription_entitlements(personal_account_id,expires_at);
ALTER TABLE public.personal_whatsapp_requests ADD COLUMN personal_account_id uuid REFERENCES public.personal_whatsapp_accounts(id) ON DELETE SET NULL;
CREATE INDEX personal_whatsapp_requests_account_idx ON public.personal_whatsapp_requests(personal_account_id,created_at);

CREATE OR REPLACE FUNCTION public.personal_wa_subscription_active(_owner uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
 SELECT EXISTS(SELECT 1 FROM public.grow_subscription_entitlements WHERE user_id=_owner AND workspace_owner_id=_owner AND plan_code='personal_whatsapp_monthly' AND personal_account_id IS NULL AND expires_at>now())
$$;

CREATE OR REPLACE FUNCTION public.personal_wa_access(_owner uuid,_instance text DEFAULT NULL,_consume boolean DEFAULT false)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $function$
DECLARE t public.personal_whatsapp_trials; a public.personal_whatsapp_accounts;
BEGIN
 IF auth.role() IS DISTINCT FROM 'service_role' THEN RAISE EXCEPTION 'forbidden'; END IF;
 IF _instance IS NOT NULL THEN
  SELECT * INTO a FROM public.personal_whatsapp_accounts WHERE green_api_instance_id=_instance;
  IF FOUND THEN
   IF a.workspace_owner_id<>_owner THEN RETURN false; END IF;
   RETURN EXISTS(SELECT 1 FROM public.grow_subscription_entitlements e WHERE e.user_id=_owner AND e.workspace_owner_id=_owner AND e.plan_code='personal_whatsapp_monthly' AND e.personal_account_id=a.id AND e.expires_at>now());
  END IF;
 END IF;
 SELECT * INTO t FROM public.personal_whatsapp_trials WHERE user_id=_owner FOR UPDATE;
 IF public.personal_wa_subscription_active(_owner) THEN UPDATE public.personal_whatsapp_trials SET status='converted' WHERE user_id=_owner AND status IN('active','deleting'); RETURN true; END IF;
 IF t.user_id IS NULL OR t.status<>'active' OR (t.activated_at IS NOT NULL AND t.expires_at<=now()) OR (_instance IS NOT NULL AND t.instance_id IS DISTINCT FROM _instance) THEN RETURN false; END IF;
 IF _consume THEN IF t.activated_at IS NULL THEN RETURN false; END IF; UPDATE public.personal_whatsapp_trials SET messages_used=messages_used+1 WHERE user_id=_owner; END IF;
 RETURN true;
END $function$;

CREATE OR REPLACE FUNCTION public.complete_grow_payment(_order_id uuid,_transaction_id text,_amount_ils numeric,_environment text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $function$
DECLARE o public.grow_payment_orders;
BEGIN
 SELECT * INTO o FROM public.grow_payment_orders WHERE id=_order_id FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'order_not_found'; END IF;
 IF o.amount_ils<>_amount_ils OR o.environment<>_environment OR nullif(_transaction_id,'') IS NULL THEN RAISE EXCEPTION 'payment_mismatch'; END IF;
 IF o.status='paid' THEN IF o.transaction_id<>_transaction_id THEN RAISE EXCEPTION 'transaction_mismatch'; END IF; RETURN jsonb_build_object('ok',true,'duplicate',true); END IF;
 IF o.status NOT IN ('pending','link_ready') THEN RAISE EXCEPTION 'order_not_payable'; END IF;
 UPDATE public.grow_payment_orders SET status='paid',transaction_id=_transaction_id,paid_at=now() WHERE id=o.id;
 IF o.environment='live' THEN
  IF o.purpose='wallet_topup' THEN PERFORM public.add_credit(o.workspace_owner_id,o.amount_ils+o.wallet_bonus_ils,'topup',o.id,'Grow wallet deposit; bonus '||o.wallet_bonus_percent||'%');
  ELSIF o.purpose<>'quick_charge' THEN
   INSERT INTO public.grow_subscription_entitlements(order_id,user_id,title,benefits,starts_at,expires_at,plan_code,workspace_owner_id,personal_account_id)
   VALUES(o.id,o.user_id,o.title,o.benefits,now(),now()+make_interval(days=>o.duration_days),o.plan_code,o.workspace_owner_id,o.personal_account_id);
   IF o.purpose='developer_subscription' THEN PERFORM public.ensure_profile_row(o.user_id); INSERT INTO public.user_roles(user_id,role) VALUES(o.user_id,'developer') ON CONFLICT(user_id,role) DO NOTHING; UPDATE public.workspace_memberships SET account_type='developer' WHERE user_id=o.user_id AND workspace_owner_id=o.user_id; END IF;
  END IF;
 END IF;
 RETURN jsonb_build_object('ok',true,'duplicate',false,'test',o.environment='sandbox');
END $function$;

CREATE OR REPLACE FUNCTION public.complete_grow_renewal(_order_id uuid,_transaction_id text,_amount_ils numeric,_environment text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $function$
DECLARE o public.grow_payment_orders; n public.grow_payment_orders; start_at timestamptz;
BEGIN
 SELECT * INTO o FROM public.grow_payment_orders WHERE id=_order_id FOR UPDATE;
 IF NOT FOUND OR o.status<>'paid' OR o.purpose<>'personal_whatsapp' OR o.amount_ils<>_amount_ils OR o.environment<>_environment OR nullif(_transaction_id,'') IS NULL THEN RAISE EXCEPTION 'payment_mismatch'; END IF;
 IF o.transaction_id=_transaction_id THEN RETURN jsonb_build_object('ok',true,'duplicate',true,'order_id',o.id); END IF;
 IF EXISTS(SELECT 1 FROM public.grow_subscription_entitlements e WHERE e.personal_account_id IS NOT DISTINCT FROM o.personal_account_id AND e.cancelled_at IS NULL AND e.auto_renew AND e.order_id=o.id)=false AND o.personal_account_id IS NOT NULL THEN RAISE EXCEPTION 'subscription_cancelled'; END IF;
 SELECT greatest(now(),coalesce(max(e.expires_at),now())) INTO start_at FROM public.grow_subscription_entitlements e WHERE e.user_id=o.user_id AND e.plan_code='personal_whatsapp_monthly' AND e.personal_account_id IS NOT DISTINCT FROM o.personal_account_id;
 INSERT INTO public.grow_payment_orders(user_id,workspace_owner_id,purpose,environment,amount_ils,duration_days,title,benefits,status,transaction_id,paid_at,customer_phone,payment_method,card_mandate,mandate_at,plan_code,personal_account_id,parent_order_id,provider_subscription_id)
 VALUES(o.user_id,o.workspace_owner_id,'personal_whatsapp',o.environment,59,30,o.title,o.benefits,'paid',_transaction_id,now(),o.customer_phone,'card',true,o.mandate_at,'personal_whatsapp_monthly',o.personal_account_id,o.id,o.provider_subscription_id) RETURNING * INTO n;
 INSERT INTO public.grow_subscription_entitlements(order_id,user_id,title,benefits,starts_at,expires_at,plan_code,workspace_owner_id,personal_account_id,auto_renew)
 SELECT n.id,n.user_id,n.title,n.benefits,start_at,start_at+interval '30 days',n.plan_code,n.workspace_owner_id,n.personal_account_id,coalesce((SELECT e.auto_renew FROM public.grow_subscription_entitlements e WHERE e.order_id=o.id),true);
 RETURN jsonb_build_object('ok',true,'duplicate',false,'order_id',n.id,'renewal',true);
END $function$;

CREATE OR REPLACE FUNCTION public.prepare_personal_wa_additional_account(_owner uuid)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $function$
DECLARE primary_row public.workspace_whatsapp_settings; existing uuid;
BEGIN
 IF auth.role() IS DISTINCT FROM 'service_role' THEN RAISE EXCEPTION 'forbidden'; END IF;
 SELECT * INTO primary_row FROM public.workspace_whatsapp_settings WHERE workspace_owner_id=_owner AND connection_type='qr_session' AND qr_status='connected';
 IF NOT FOUND OR NOT public.personal_wa_access(_owner,primary_row.green_api_instance_id,false) THEN RAISE EXCEPTION 'active_primary_required'; END IF;
 SELECT a.id INTO existing FROM public.personal_whatsapp_accounts a WHERE a.workspace_owner_id=_owner AND a.green_api_instance_id IS NULL AND NOT EXISTS(SELECT 1 FROM public.grow_subscription_entitlements e WHERE e.personal_account_id=a.id AND e.expires_at>now()) ORDER BY a.created_at DESC LIMIT 1;
 IF existing IS NOT NULL THEN RETURN existing; END IF;
 INSERT INTO public.personal_whatsapp_accounts(user_id,workspace_owner_id) VALUES(_owner,_owner) RETURNING id INTO existing;
 RETURN existing;
END $function$;

CREATE OR REPLACE FUNCTION public.claim_personal_wa_additional_provision(_owner uuid,_account uuid)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $function$
DECLARE claim uuid:=gen_random_uuid();
BEGIN
 IF auth.role() IS DISTINCT FROM 'service_role' THEN RAISE EXCEPTION 'forbidden'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.grow_subscription_entitlements e WHERE e.personal_account_id=_account AND e.user_id=_owner AND e.expires_at>now()) THEN RAISE EXCEPTION 'payment_required'; END IF;
 UPDATE public.personal_whatsapp_accounts SET personal_provision_claim=claim,personal_provision_until=now()+interval '90 seconds',updated_at=now() WHERE id=_account AND workspace_owner_id=_owner AND (personal_provision_until IS NULL OR personal_provision_until<now());
 IF NOT FOUND THEN RETURN NULL; END IF; RETURN claim;
END $function$;

CREATE OR REPLACE FUNCTION public.save_personal_wa_additional_provision(_owner uuid,_account uuid,_claim uuid,_instance text,_token text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $function$
BEGIN
 IF auth.role() IS DISTINCT FROM 'service_role' OR _instance!~'^[0-9]{1,12}$' OR length(_token)<1 THEN RETURN false; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.grow_subscription_entitlements e WHERE e.personal_account_id=_account AND e.user_id=_owner AND e.expires_at>now()) THEN RETURN false; END IF;
 IF EXISTS(SELECT 1 FROM public.workspace_whatsapp_settings WHERE green_api_instance_id=_instance) OR EXISTS(SELECT 1 FROM public.personal_whatsapp_accounts WHERE green_api_instance_id=_instance AND id<>_account) THEN RETURN false; END IF;
 UPDATE public.personal_whatsapp_accounts SET green_api_instance_id=_instance,green_api_token=_token,qr_status='pending',last_checked_at=now(),updated_at=now() WHERE id=_account AND workspace_owner_id=_owner AND personal_provision_claim=_claim AND personal_provision_until>now();
 RETURN FOUND;
END $function$;

CREATE OR REPLACE FUNCTION public.release_personal_wa_additional_provision(_owner uuid,_account uuid,_claim uuid)
RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path=public AS $function$
 UPDATE public.personal_whatsapp_accounts SET personal_provision_claim=NULL,personal_provision_until=NULL WHERE id=_account AND workspace_owner_id=_owner AND personal_provision_claim=_claim
$function$;

CREATE OR REPLACE FUNCTION public.cancel_personal_wa_additional_billing(_owner uuid,_account uuid)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $function$
BEGIN
 IF auth.role() IS DISTINCT FROM 'service_role' THEN RAISE EXCEPTION 'forbidden'; END IF;
 UPDATE public.grow_subscription_entitlements SET auto_renew=false,cancelled_at=now() WHERE personal_account_id=_account AND user_id=_owner AND cancelled_at IS NULL;
 UPDATE public.personal_whatsapp_accounts SET billing_cancelled_at=now(),updated_at=now() WHERE id=_account AND workspace_owner_id=_owner;
 RETURN FOUND;
END $function$;

CREATE OR REPLACE FUNCTION public.finalize_personal_wa_additional_disconnect(_owner uuid,_account uuid,_instance text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $function$
BEGIN
 IF auth.role() IS DISTINCT FROM 'service_role' THEN RAISE EXCEPTION 'forbidden'; END IF;
 UPDATE public.personal_whatsapp_accounts SET green_api_instance_id=NULL,green_api_token=NULL,qr_status='disconnected',qr_phone=NULL,link_progress=NULL,billing_cancelled_at=now(),last_checked_at=now(),updated_at=now() WHERE id=_account AND workspace_owner_id=_owner AND green_api_instance_id=_instance;
 IF NOT FOUND THEN RETURN false; END IF;
 UPDATE public.grow_subscription_entitlements SET auto_renew=false,cancelled_at=now() WHERE personal_account_id=_account AND user_id=_owner AND cancelled_at IS NULL;
 UPDATE public.campaign_activity_queue SET status='cancelled',last_error='personal_instance_deleted' WHERE workspace_owner_id=_owner AND wa_instance_id=_instance AND status='pending';
 RETURN true;
END $function$;

CREATE OR REPLACE FUNCTION public.enqueue_personal_wa_campaign(_owner uuid,_instance text,_batch uuid,_kind text,_targets jsonb,_message text,_ack boolean)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $function$
DECLARE s public.personal_whatsapp_campaign_limits; slot timestamptz; target jsonb; job uuid; ids jsonb:='[]'; n integer; existing jsonb;
BEGIN
 IF NOT coalesce(_ack,false) OR _kind NOT IN ('group','status','contact') OR length(trim(_message))=0 OR length(_message)>(CASE WHEN _kind='status' THEN 500 ELSE 4000 END) THEN RAISE EXCEPTION 'Invalid campaign or missing risk acknowledgement'; END IF;
 IF jsonb_typeof(_targets)<>'array' THEN RAISE EXCEPTION 'Invalid targets'; END IF;
 n:=jsonb_array_length(_targets); IF n<1 OR n>25 OR (_kind='status' AND n<>1) THEN RAISE EXCEPTION 'Maximum 25 targets per launch'; END IF;
 IF EXISTS(SELECT 1 FROM jsonb_array_elements(_targets)t WHERE (_kind='group' AND (t->>'id' IS NULL OR t->>'id'!~'^[0-9-]+@g[.]us$')) OR (_kind='contact' AND (t->>'id' IS NULL OR t->>'id'!~'^972[0-9]{8,9}@c[.]us$')) OR (_kind='status' AND t->>'id' IS DISTINCT FROM 'status')) OR (SELECT count(DISTINCT t->>'id') FROM jsonb_array_elements(_targets)t)<>n THEN RAISE EXCEPTION 'Invalid or duplicate targets'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.workspace_whatsapp_settings w WHERE w.workspace_owner_id=_owner AND w.connection_type='qr_session' AND w.qr_status='connected' AND w.green_api_instance_id=_instance AND coalesce(w.green_api_token,'')<>'') AND NOT EXISTS(SELECT 1 FROM public.personal_whatsapp_accounts a WHERE a.workspace_owner_id=_owner AND a.qr_status='connected' AND a.green_api_instance_id=_instance AND coalesce(a.green_api_token,'')<>'') THEN RAISE EXCEPTION 'Use your own connected personal WhatsApp'; END IF;
 INSERT INTO public.personal_whatsapp_campaign_limits(instance_id,workspace_owner_id) VALUES(_instance,_owner) ON CONFLICT DO NOTHING;
 SELECT * INTO s FROM public.personal_whatsapp_campaign_limits WHERE instance_id=_instance FOR UPDATE;
 IF s.workspace_owner_id<>_owner THEN RAISE EXCEPTION 'Connection belongs to another workspace'; END IF;
 SELECT jsonb_agg(id ORDER BY scheduled_for) INTO existing FROM public.campaign_activity_queue WHERE wa_instance_id=_instance AND payload->>'wa_batch'=_batch::text;
 IF existing IS NOT NULL THEN RETURN jsonb_build_object('ids',existing,'duplicate',true); END IF;
 IF s.paused THEN RAISE EXCEPTION 'Personal WhatsApp campaigns are paused'; END IF;
 IF (SELECT count(*) FROM public.campaign_activity_queue WHERE wa_instance_id=_instance AND status IN('pending','processing'))+n>100 THEN RAISE EXCEPTION 'Maximum 100 queued targets'; END IF;
 slot:=greatest(now(),s.next_batch_at,s.next_send_at);
 FOR target IN SELECT value FROM jsonb_array_elements(_targets) LOOP
  INSERT INTO public.campaign_activity_queue(activity_type,workspace_owner_id,created_by,runner,target_ref,target_label,payload,scheduled_for,wa_instance_id,wa_risk_acknowledged_at) VALUES('outreach',_owner,_owner,'personal_green',target->>'id',left(coalesce(target->>'name','סטורי'),200),jsonb_build_object('wa_kind',_kind,'wa_batch',_batch,'body',_message,'risk_version','personal-wa-v1'),slot,_instance,now()) RETURNING id INTO job;
  ids:=ids||jsonb_build_array(job); slot:=slot+make_interval(secs=>20+floor(random()*41)::integer);
 END LOOP;
 UPDATE public.personal_whatsapp_campaign_limits SET next_batch_at=slot+interval '5 minutes',updated_at=now() WHERE instance_id=_instance;
 RETURN jsonb_build_object('ids',ids,'duplicate',false);
END $function$;

CREATE OR REPLACE FUNCTION public.claim_personal_wa_job(_instance text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $function$
DECLARE s public.personal_whatsapp_campaign_limits; q public.campaign_activity_queue; today date:=(now() AT TIME ZONE 'Asia/Jerusalem')::date; next_day timestamptz;
BEGIN
 IF auth.role() IS DISTINCT FROM 'service_role' THEN RAISE EXCEPTION 'forbidden'; END IF;
 SELECT * INTO s FROM public.personal_whatsapp_campaign_limits WHERE instance_id=_instance FOR UPDATE;
 IF NOT FOUND OR s.paused OR s.next_send_at>now() THEN RETURN NULL; END IF;
 IF EXISTS(SELECT 1 FROM public.campaign_activity_queue WHERE wa_instance_id=_instance AND status='processing') THEN UPDATE public.personal_whatsapp_campaign_limits SET paused=true,pause_reason='uncertain_delivery_review',updated_at=now() WHERE instance_id=_instance; RETURN NULL; END IF;
 IF s.day<>today THEN UPDATE public.personal_whatsapp_campaign_limits SET day=today,attempts=0,status_attempts=0 WHERE instance_id=_instance RETURNING * INTO s; END IF;
 SELECT * INTO q FROM public.campaign_activity_queue WHERE wa_instance_id=_instance AND status='pending' AND scheduled_for<=now() ORDER BY scheduled_for,id LIMIT 1 FOR UPDATE;
 IF NOT FOUND THEN RETURN NULL; END IF;
 IF s.attempts>=100 OR (q.payload->>'wa_kind'='status' AND s.status_attempts>=3) THEN next_day:=((today+1)::timestamp+interval '9 hours') AT TIME ZONE 'Asia/Jerusalem'; UPDATE public.campaign_activity_queue SET scheduled_for=greatest(scheduled_for,next_day) WHERE wa_instance_id=_instance AND status='pending' AND (s.attempts>=100 OR payload->>'wa_kind'='status'); RETURN NULL; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.workspace_whatsapp_settings w WHERE w.workspace_owner_id=q.workspace_owner_id AND w.green_api_instance_id=_instance AND w.connection_type='qr_session' AND w.qr_status='connected') AND NOT EXISTS(SELECT 1 FROM public.personal_whatsapp_accounts a WHERE a.workspace_owner_id=q.workspace_owner_id AND a.green_api_instance_id=_instance AND a.qr_status='connected') THEN UPDATE public.personal_whatsapp_campaign_limits SET paused=true,pause_reason='connection_changed',updated_at=now() WHERE instance_id=_instance; RETURN NULL; END IF;
 IF NOT public.personal_wa_access(q.workspace_owner_id,_instance,true) THEN UPDATE public.personal_whatsapp_campaign_limits SET paused=true,pause_reason='trial_expired_or_limit',updated_at=now() WHERE instance_id=_instance; RETURN NULL; END IF;
 UPDATE public.personal_whatsapp_campaign_limits SET attempts=attempts+1,status_attempts=status_attempts+(CASE WHEN q.payload->>'wa_kind'='status' THEN 1 ELSE 0 END),next_send_at=now()+make_interval(secs=>20+floor(random()*41)::integer),updated_at=now() WHERE instance_id=_instance;
 UPDATE public.campaign_activity_queue SET status='processing',processed_at=now(),attempts=attempts+1,claimed_by=gen_random_uuid(),claim_expires_at=now()+interval '2 minutes' WHERE id=q.id RETURNING * INTO q;
 RETURN to_jsonb(q);
END $function$;

REVOKE ALL ON FUNCTION public.prepare_personal_wa_additional_account(uuid),public.claim_personal_wa_additional_provision(uuid,uuid),public.save_personal_wa_additional_provision(uuid,uuid,uuid,text,text),public.release_personal_wa_additional_provision(uuid,uuid,uuid),public.cancel_personal_wa_additional_billing(uuid,uuid),public.finalize_personal_wa_additional_disconnect(uuid,uuid,text),public.complete_grow_renewal(uuid,text,numeric,text) FROM public,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.prepare_personal_wa_additional_account(uuid),public.claim_personal_wa_additional_provision(uuid,uuid),public.save_personal_wa_additional_provision(uuid,uuid,uuid,text,text),public.release_personal_wa_additional_provision(uuid,uuid,uuid),public.cancel_personal_wa_additional_billing(uuid,uuid),public.finalize_personal_wa_additional_disconnect(uuid,uuid,text),public.complete_grow_renewal(uuid,text,numeric,text) TO service_role;