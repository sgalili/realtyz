CREATE TABLE public.personal_wa_contact_sync (
 workspace_owner_id uuid NOT NULL, instance_id text NOT NULL, rows jsonb NOT NULL DEFAULT '[]', cursor integer NOT NULL DEFAULT 0, phase text NOT NULL DEFAULT 'list', lease_token uuid, lease_until timestamptz, attempts integer NOT NULL DEFAULT 0, last_error text, completed_at timestamptz, updated_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY(workspace_owner_id,instance_id)
);
GRANT SELECT ON public.personal_wa_contact_sync TO authenticated;
GRANT ALL ON public.personal_wa_contact_sync TO service_role;
ALTER TABLE public.personal_wa_contact_sync ENABLE ROW LEVEL SECURITY;
CREATE POLICY "owner reads contact sync" ON public.personal_wa_contact_sync FOR SELECT TO authenticated USING(workspace_owner_id=(select auth.uid()));
GRANT ALL ON public.personal_wa_recipient_snapshots TO service_role;
CREATE FUNCTION public.wake_personal_wa_contact_sync(_owner uuid,_instance text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$ BEGIN
 PERFORM net.http_post(url:='https://toraff.co.il/api/public/whatsapp/contact-sync',headers:=public.internal_call_headers(),body:=jsonb_build_object('owner',_owner,'instance',_instance),timeout_milliseconds:=55000);
END $$;
CREATE FUNCTION public.queue_personal_wa_contact_sync(_owner uuid,_instance text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$ BEGIN
 INSERT INTO public.personal_wa_contact_sync(workspace_owner_id,instance_id) VALUES(_owner,_instance) ON CONFLICT(workspace_owner_id,instance_id) DO UPDATE SET phase='list',cursor=0,attempts=0,last_error=NULL,updated_at=now() WHERE personal_wa_contact_sync.phase='done' AND personal_wa_contact_sync.updated_at<now()-interval '5 minutes';
 PERFORM public.wake_personal_wa_contact_sync(_owner,_instance);
END $$;
CREATE FUNCTION public.claim_personal_wa_contact_sync(_owner uuid,_instance text,_token uuid) RETURNS SETOF public.personal_wa_contact_sync LANGUAGE sql SECURITY DEFINER SET search_path=public AS $$
 UPDATE public.personal_wa_contact_sync SET lease_token=_token,lease_until=now()+interval '90 seconds' WHERE workspace_owner_id=_owner AND instance_id=_instance AND phase<>'done' AND attempts<5 AND (lease_until IS NULL OR lease_until<now()) RETURNING *;
$$;
CREATE FUNCTION public.save_personal_wa_contact_sync(_owner uuid,_instance text,_token uuid,_rows jsonb,_cursor integer,_phase text,_error text DEFAULT NULL) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE accepted boolean; BEGIN
 UPDATE public.personal_wa_contact_sync SET rows=_rows,cursor=_cursor,phase=_phase,lease_token=NULL,lease_until=NULL,attempts=CASE WHEN _error IS NULL THEN 0 ELSE attempts+1 END,last_error=_error,updated_at=now(),completed_at=CASE WHEN _phase='done' THEN now() ELSE completed_at END WHERE workspace_owner_id=_owner AND instance_id=_instance AND lease_token=_token;
 accepted:=FOUND; IF NOT accepted THEN RETURN false; END IF;
 IF _error IS NULL THEN
 INSERT INTO public.personal_wa_recipient_snapshots(user_id,workspace_owner_id,instance_id,kind,rows) VALUES(_owner,_owner,_instance,'contacts',_rows) ON CONFLICT(user_id,workspace_owner_id,instance_id,kind) DO UPDATE SET rows=excluded.rows,updated_at=now() WHERE personal_wa_recipient_snapshots.rows IS DISTINCT FROM excluded.rows;
 END IF;
 IF _phase<>'done' AND (SELECT attempts<5 FROM public.personal_wa_contact_sync WHERE workspace_owner_id=_owner AND instance_id=_instance) THEN PERFORM public.wake_personal_wa_contact_sync(_owner,_instance); END IF;
 RETURN true; END $$;
CREATE FUNCTION public.personal_wa_contact_sync_on_connection() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$ BEGIN
 IF NEW.qr_status='connected' AND NEW.green_api_instance_id IS NOT NULL AND (TG_OP='INSERT' OR OLD.qr_status IS DISTINCT FROM NEW.qr_status OR OLD.green_api_instance_id IS DISTINCT FROM NEW.green_api_instance_id) THEN PERFORM public.queue_personal_wa_contact_sync(NEW.workspace_owner_id,NEW.green_api_instance_id); END IF; RETURN NEW;
END $$;
CREATE TRIGGER personal_wa_contacts_primary AFTER INSERT OR UPDATE OF qr_status,green_api_instance_id ON public.workspace_whatsapp_settings FOR EACH ROW EXECUTE FUNCTION public.personal_wa_contact_sync_on_connection();
CREATE TRIGGER personal_wa_contacts_secondary AFTER INSERT OR UPDATE OF qr_status,green_api_instance_id ON public.personal_whatsapp_accounts FOR EACH ROW EXECUTE FUNCTION public.personal_wa_contact_sync_on_connection();
REVOKE ALL ON FUNCTION public.wake_personal_wa_contact_sync(uuid,text),public.queue_personal_wa_contact_sync(uuid,text),public.claim_personal_wa_contact_sync(uuid,text,uuid),public.save_personal_wa_contact_sync(uuid,text,uuid,jsonb,integer,text,text),public.personal_wa_contact_sync_on_connection() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.wake_personal_wa_contact_sync(uuid,text),public.queue_personal_wa_contact_sync(uuid,text),public.claim_personal_wa_contact_sync(uuid,text,uuid),public.save_personal_wa_contact_sync(uuid,text,uuid,jsonb,integer,text,text) TO service_role;