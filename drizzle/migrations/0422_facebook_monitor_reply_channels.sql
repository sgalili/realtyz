ALTER TABLE public.fb_monitor_outbox ADD COLUMN IF NOT EXISTS channel text NOT NULL DEFAULT 'messenger' CHECK(channel IN ('messenger','comment'));
CREATE OR REPLACE FUNCTION public.fb_monitor_claim_send(_match uuid,_version integer,_body text,_key text,_actor uuid,_channel text,_require_autopilot boolean) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE m public.fb_monitor_matches;result uuid;
BEGIN
SELECT * INTO m FROM public.fb_monitor_matches WHERE id=_match FOR UPDATE;
IF NOT FOUND OR m.draft_version<>_version THEN RAISE EXCEPTION 'draft_changed';END IF;
IF _require_autopilot AND (m.mode<>'autopilot' OR m.recommended_action='skip' OR _channel<>'messenger') THEN RAISE EXCEPTION 'autopilot_stopped';END IF;
IF _channel NOT IN ('messenger','comment') OR (_channel='comment' AND (m.source_kind<>'comment' OR m.post_url IS NULL)) THEN RAISE EXCEPTION 'invalid_target';END IF;
IF length(trim(_body))=0 OR length(_body)>4000 THEN RAISE EXCEPTION 'invalid_body';END IF;
INSERT INTO public.fb_monitor_outbox(workspace_owner_id,match_id,requested_by,request_key,body,draft_version,channel)VALUES(m.workspace_owner_id,m.id,_actor,_key,_body,_version,_channel)ON CONFLICT(workspace_owner_id,request_key)DO NOTHING RETURNING id INTO result;
IF result IS NULL THEN SELECT id INTO result FROM public.fb_monitor_outbox WHERE workspace_owner_id=m.workspace_owner_id AND request_key=_key;END IF;
RETURN result;
END $$;
REVOKE ALL ON FUNCTION public.fb_monitor_claim_send(uuid,integer,text,text,uuid,text,boolean) FROM PUBLIC,anon,authenticated;GRANT EXECUTE ON FUNCTION public.fb_monitor_claim_send(uuid,integer,text,text,uuid,text,boolean) TO service_role;