ALTER TABLE public.app_feedback ADD COLUMN attachments jsonb NOT NULL DEFAULT '[]'::jsonb;
CREATE POLICY feedback_files_insert ON storage.objects FOR INSERT TO authenticated WITH CHECK (bucket_id='app-feedback-files' AND (storage.foldername(name))[1]=(select auth.uid())::text);
CREATE POLICY feedback_files_read ON storage.objects FOR SELECT TO authenticated USING (bucket_id='app-feedback-files' AND ((storage.foldername(name))[1]=(select auth.uid())::text OR ((select public.has_role((select auth.uid()),'super_admin')) AND EXISTS(SELECT 1 FROM public.app_feedback f WHERE f.attachments @> jsonb_build_array(jsonb_build_object('path',name))))));
CREATE FUNCTION public.record_app_feedback_files(_id uuid,_user uuid,_topic text,_content text,_sender text,_body text,_files jsonb) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE result jsonb; prior jsonb;
BEGIN
 IF jsonb_typeof(_files)<>'array' OR jsonb_array_length(_files)>5 THEN RAISE EXCEPTION 'invalid_files'; END IF;
 result:=public.record_app_feedback(_id,_user,_topic,_content,_sender,_body);
 IF (result->>'created')::boolean THEN
  UPDATE public.app_feedback SET attachments=_files WHERE id=_id AND user_id=_user;
  UPDATE public.notifications SET deep_link='/feedback?feedback='||_id::text WHERE event_type='app_feedback' AND deep_link='/contact?feedback='||_id::text;
 ELSE
  SELECT attachments INTO prior FROM public.app_feedback WHERE id=_id AND user_id=_user;
  IF prior IS DISTINCT FROM _files THEN RAISE EXCEPTION 'feedback_files_changed'; END IF;
 END IF;
 RETURN result;
END $$;
REVOKE ALL ON FUNCTION public.record_app_feedback_files(uuid,uuid,text,text,text,text,jsonb) FROM public,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.record_app_feedback_files(uuid,uuid,text,text,text,text,jsonb) TO service_role;