CREATE TABLE public.rita_ordered_whatsapp_sends (
 flow_key text NOT NULL, step text NOT NULL,
 workspace_owner_id uuid, phone text NOT NULL CHECK(phone ~ '^[0-9]{8,15}$'),
 status text NOT NULL DEFAULT 'sending' CHECK(status IN ('sending','accepted','failed','needs_review')),
 provider_message_id text, error text, created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(flow_key,step)
);
GRANT ALL ON public.rita_ordered_whatsapp_sends TO service_role;
REVOKE ALL ON public.rita_ordered_whatsapp_sends FROM anon,authenticated;
ALTER TABLE public.rita_ordered_whatsapp_sends ENABLE ROW LEVEL SECURITY;
CREATE OR REPLACE FUNCTION public.claim_rita_ordered_send(_flow text,_step text,_phone text,_owner uuid DEFAULT NULL) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE item public.rita_ordered_whatsapp_sends; did_claim boolean;
BEGIN
 IF auth.role() IS DISTINCT FROM 'service_role' THEN RAISE EXCEPTION 'Forbidden' USING ERRCODE='42501'; END IF;
 IF length(_flow) NOT BETWEEN 1 AND 400 OR _step NOT IN ('image','text','dialing','thanks','menu') OR _phone !~ '^[0-9]{8,15}$' THEN RAISE EXCEPTION 'Invalid send'; END IF;
 INSERT INTO public.rita_ordered_whatsapp_sends(flow_key,step,phone,workspace_owner_id) VALUES(_flow,_step,_phone,_owner) ON CONFLICT DO NOTHING;
 did_claim:=FOUND;
 SELECT * INTO item FROM public.rita_ordered_whatsapp_sends WHERE flow_key=_flow AND step=_step FOR UPDATE;
 IF item.phone IS DISTINCT FROM _phone OR item.workspace_owner_id IS DISTINCT FROM _owner THEN RAISE EXCEPTION 'Send scope mismatch' USING ERRCODE='42501'; END IF;
 RETURN to_jsonb(item)||jsonb_build_object('claimed',did_claim);
END $$;
REVOKE ALL ON FUNCTION public.claim_rita_ordered_send(text,text,text,uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.claim_rita_ordered_send(text,text,text,uuid) TO service_role;
DO $$ DECLARE definition text; BEGIN
 SELECT pg_get_functiondef('public.accept_invited_broker_demo(uuid,text,text,text,text)'::regprocedure) INTO definition;
 definition:=replace(definition,'כן|כן בבקשה|אשמח|אשמח לשיחה|תתקשרי|התקשרי אליי|כן תתקשרי|אפשר להתקשר|אפשר להתקשר עכשיו','כן|כן בבקשה|אשמח|אשמח לשיחה|תתקשרי|התקשרי אליי|כן תתקשרי|אפשר להתקשר|אפשר להתקשר עכשיו|יאללה|בטח');
 EXECUTE definition;
END $$;