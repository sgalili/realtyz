ALTER TABLE public.fb_monitor_attributions ADD COLUMN IF NOT EXISTS run_id uuid REFERENCES public.fb_monitor_runs(id) ON DELETE SET NULL;
CREATE OR REPLACE FUNCTION public.fb_monitor_finish_reply(_outbox uuid, _workspace uuid, _token uuid, _status text, _error text) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE o public.fb_monitor_outbox;
BEGIN
IF _status NOT IN ('sent','failed','uncertain') THEN RAISE EXCEPTION 'invalid_status'; END IF;
SELECT * INTO o FROM public.fb_monitor_outbox WHERE id=_outbox AND workspace_owner_id=_workspace AND dispatch_token=_token FOR UPDATE;
IF NOT FOUND THEN RAISE EXCEPTION 'unknown_dispatch'; END IF;
IF o.status='sent' THEN RETURN true; END IF;
IF o.status NOT IN ('sending','uncertain') THEN RETURN true; END IF;
UPDATE public.fb_monitor_outbox SET status=_status,error=_error,sent_at=CASE WHEN _status='sent' THEN now() ELSE NULL END WHERE id=o.id;
IF _status='sent' THEN
INSERT INTO public.fb_monitor_turns(workspace_owner_id,match_id,external_id,direction,content) VALUES(o.workspace_owner_id,o.match_id,'send:'||o.id,'outbound',o.body) ON CONFLICT(match_id,external_id) DO NOTHING;
UPDATE public.fb_monitor_matches SET status='sent',sequence_step=sequence_step+1,draft_message=NULL,next_step='ממתין לתשובת המשתמש',last_error=NULL,updated_at=now() WHERE id=o.match_id AND workspace_owner_id=o.workspace_owner_id;
ELSE
UPDATE public.fb_monitor_matches SET last_error=_error,updated_at=now() WHERE id=o.match_id AND workspace_owner_id=o.workspace_owner_id;
END IF;
RETURN true;
END $$;
REVOKE ALL ON FUNCTION public.fb_monitor_finish_reply(uuid,uuid,uuid,text,text) FROM PUBLIC,anon,authenticated; GRANT EXECUTE ON FUNCTION public.fb_monitor_finish_reply(uuid,uuid,uuid,text,text) TO service_role;