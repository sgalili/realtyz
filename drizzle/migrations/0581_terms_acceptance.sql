-- Terms acceptance record: the version of the terms of use and privacy policy a user accepted at sign in, and when.
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS terms_version text, ADD COLUMN IF NOT EXISTS terms_accepted_at timestamptz;

CREATE OR REPLACE FUNCTION public.accept_terms(_version text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE me uuid := auth.uid();
BEGIN
 IF me IS NULL THEN RAISE EXCEPTION 'not_authenticated' USING ERRCODE='42501'; END IF;
 IF _version IS NULL OR length(_version) NOT BETWEEN 4 AND 40 THEN RAISE EXCEPTION 'invalid_version'; END IF;
 UPDATE public.profiles SET terms_version=_version, terms_accepted_at=now() WHERE id=me AND terms_version IS DISTINCT FROM _version;
 INSERT INTO public.audit_logs(actor_id,action,target_table,target_id,details)
  SELECT me,'user.accept_terms','profiles',me::text,jsonb_build_object('version',_version) WHERE FOUND;
 RETURN jsonb_build_object('ok',true);
END $$;
REVOKE ALL ON FUNCTION public.accept_terms(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.accept_terms(text) TO authenticated;

INSERT INTO public.deploy_migrations_applied(name) VALUES ('20261220230000_terms_acceptance') ON CONFLICT DO NOTHING;
