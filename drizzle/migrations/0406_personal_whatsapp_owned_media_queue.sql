CREATE POLICY personal_wa_media_read ON storage.objects FOR SELECT TO authenticated USING(bucket_id='personal-wa-media' AND (storage.foldername(name))[1]=(SELECT auth.uid())::text);
CREATE POLICY personal_wa_media_insert ON storage.objects FOR INSERT TO authenticated WITH CHECK(bucket_id='personal-wa-media' AND (storage.foldername(name))[1]=(SELECT auth.uid())::text);
CREATE POLICY personal_wa_media_delete ON storage.objects FOR DELETE TO authenticated USING(bucket_id='personal-wa-media' AND (storage.foldername(name))[1]=(SELECT auth.uid())::text);
CREATE FUNCTION public.enqueue_personal_wa_campaign_media(_owner uuid,_instance text,_batch uuid,_kind text,_targets jsonb,_message text,_ack boolean,_media jsonb) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$ DECLARE result jsonb; BEGIN
IF auth.role() IS DISTINCT FROM 'service_role' THEN RAISE EXCEPTION 'forbidden'; END IF;
IF _media IS NOT NULL AND (_media->>'path' IS NULL OR split_part(_media->>'path','/',1)<>_owner::text OR length(_media->>'name')>200) THEN RAISE EXCEPTION 'invalid_owned_media'; END IF;
result:=public.enqueue_personal_wa_campaign(_owner,_instance,_batch,_kind,_targets,_message,_ack);
IF NOT coalesce((result->>'duplicate')::boolean,false) THEN UPDATE public.campaign_activity_queue SET payload=payload||jsonb_build_object('media',_media) WHERE workspace_owner_id=_owner AND wa_instance_id=_instance AND payload->>'wa_batch'=_batch::text; END IF;
RETURN result; END $$;
REVOKE ALL ON FUNCTION public.enqueue_personal_wa_campaign_media(uuid,text,uuid,text,jsonb,text,boolean,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.enqueue_personal_wa_campaign_media(uuid,text,uuid,text,jsonb,text,boolean,jsonb) TO service_role;