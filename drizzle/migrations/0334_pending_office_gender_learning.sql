CREATE TABLE public.learned_broker_genders (name_key text PRIMARY KEY, gender text NOT NULL CHECK(gender IN ('male','female')), learned_by uuid NOT NULL REFERENCES public.profiles(id), updated_at timestamptz NOT NULL DEFAULT now());
GRANT SELECT ON public.learned_broker_genders TO authenticated;
GRANT ALL ON public.learned_broker_genders TO service_role;
ALTER TABLE public.learned_broker_genders ENABLE ROW LEVEL SECURITY;
CREATE POLICY learned_gender_admin_read ON public.learned_broker_genders FOR SELECT TO authenticated USING(public.has_role(auth.uid(),'super_admin'));
ALTER TABLE public.admin_broker_onboarding ADD COLUMN manual_request_id uuid;
CREATE UNIQUE INDEX admin_broker_manual_request_unique ON public.admin_broker_onboarding(manual_request_id) WHERE manual_request_id IS NOT NULL;
DO $$ DECLARE definition text; BEGIN SELECT pg_get_functiondef('public.guess_gender_from_name(text)'::regprocedure) INTO definition; EXECUTE replace(definition,'public.guess_gender_from_name(','public.broker_gender_dictionary('); END $$;
CREATE OR REPLACE FUNCTION public.broker_gender_name_key(_full text) RETURNS text LANGUAGE plpgsql IMMUTABLE SET search_path=public AS $$
DECLARE parts text[]; i integer:=1; n text; two text;
BEGIN
 parts:=array_remove(regexp_split_to_array(btrim(regexp_replace(regexp_replace(lower(normalize(coalesce(_full,''),NFKC)), '[֑-ׇ]', '', 'g'), '["''״׳()\[\]{}.,!?:/\\\-–—_]+', ' ', 'g')), '\s+'), '');
 WHILE i<=coalesce(array_length(parts,1),0) AND parts[i]=ANY(ARRAY['עוד','דר','עו','ד','אדריכל','מתווך','מתווכת','מר','גב','גברת','הרב','משרד','משרדי','תיווך','נכסי','נכסים','נדלן','נדל','ן','סוכנות','מנהל','בניהול','של','real','estate','office','agency','broker']) LOOP i:=i+1; END LOOP;
 IF i>coalesce(array_length(parts,1),0) THEN RETURN NULL; END IF;
 n:=parts[i]; two:=n||' '||coalesce(parts[i+1],'');
 IF two IN ('בת אל','בת שבע') THEN RETURN two; END IF;
 RETURN CASE n WHEN 'avi' THEN 'אבי' WHEN 'david' THEN 'דוד' WHEN 'yossi' THEN 'יוסי' WHEN 'yosef' THEN 'יוסף' WHEN 'moshe' THEN 'משה' WHEN 'eli' THEN 'אלי' WHEN 'amir' THEN 'אמיר' WHEN 'ilan' THEN 'אילן' WHEN 'ilanah' THEN 'אילנה' WHEN 'ilanit' THEN 'אילנית' WHEN 'dana' THEN 'דנה' WHEN 'doli' THEN 'דולי' WHEN 'natalie' THEN 'נטלי' WHEN 'natali' THEN 'נטלי' WHEN 'michal' THEN 'מיכל' WHEN 'rita' THEN 'ריטה' WHEN 'udi' THEN 'אודי' WHEN 'nuriel' THEN 'נוריאל' WHEN 'shlomi' THEN 'שלומי' ELSE n END;
END $$;
CREATE OR REPLACE FUNCTION public.guess_gender_from_name(_full text) RETURNS text LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public AS $$
DECLARE n text:=public.broker_gender_name_key(_full); learned text;
BEGIN
 SELECT gender INTO learned FROM public.learned_broker_genders WHERE name_key=n;
 IF learned IS NOT NULL THEN RETURN learned; END IF;
 IF n IN ('אודי','נוריאל','אילן') THEN RETURN 'male'; END IF;
 IF n IN ('דולי','אילנה') THEN RETURN 'female'; END IF;
 RETURN public.broker_gender_dictionary(n);
END $$;
CREATE OR REPLACE FUNCTION public.save_pending_broker_gender(_broker uuid,_gender text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE name text; key text;
BEGIN
 IF auth.uid() IS NULL OR NOT public.has_role(auth.uid(),'super_admin') THEN RAISE EXCEPTION 'forbidden' USING ERRCODE='42501'; END IF;
 IF _gender NOT IN ('male','female') OR _gender IS NULL THEN RAISE EXCEPTION 'invalid gender'; END IF;
 SELECT p.full_name INTO name FROM public.profiles p JOIN public.admin_broker_onboarding o ON o.user_id=p.id WHERE p.id=_broker AND o.first_login_at IS NULL AND o.import_source IS NOT NULL FOR UPDATE OF p;
 IF NOT FOUND THEN RAISE EXCEPTION 'not pending'; END IF;
 UPDATE public.profiles SET gender=_gender WHERE id=_broker;
 key:=public.broker_gender_name_key(name);
 IF key IS NOT NULL THEN INSERT INTO public.learned_broker_genders(name_key,gender,learned_by) VALUES(key,_gender,auth.uid()) ON CONFLICT(name_key) DO UPDATE SET gender=excluded.gender,learned_by=excluded.learned_by,updated_at=now(); END IF;
 INSERT INTO public.audit_logs(actor_id,action,target_table,target_id,details) VALUES(auth.uid(),'super_admin.broker_gender_set','profiles',_broker,jsonb_build_object('gender',_gender,'learned',key IS NOT NULL));
END $$;
REVOKE ALL ON FUNCTION public.save_pending_broker_gender(uuid,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.save_pending_broker_gender(uuid,text) TO authenticated;
CREATE OR REPLACE FUNCTION public.admin_classify_verified_broker_genders(_process boolean DEFAULT false) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE r record; guessed text; done integer:=0; saved integer:=0; remaining integer; total_pending integer;
BEGIN
 IF auth.uid() IS NULL OR NOT public.has_role(auth.uid(),'super_admin') THEN RAISE EXCEPTION 'forbidden' USING ERRCODE='42501'; END IF;
 IF _process THEN
 FOR r IN SELECT p.id,p.full_name FROM public.profiles p JOIN public.admin_broker_onboarding o ON o.user_id=p.id WHERE p.gender IS NULL AND o.import_source IS NOT NULL AND o.first_login_at IS NULL AND o.first_invitation_at IS NULL AND p.id IN (SELECT public.pending_import_account_ids()) AND public.guess_gender_from_name(p.full_name) IS NOT NULL ORDER BY p.id LIMIT 50 FOR UPDATE OF p SKIP LOCKED LOOP
 guessed:=public.guess_gender_from_name(r.full_name);
 UPDATE public.profiles SET gender=guessed WHERE id=r.id AND gender IS NULL;
 saved:=saved+1; done:=done+1;
 END LOOP;
 END IF;
 SELECT count(*),count(*) FILTER(WHERE public.guess_gender_from_name(p.full_name) IS NOT NULL) INTO total_pending,remaining FROM public.profiles p JOIN public.admin_broker_onboarding o ON o.user_id=p.id WHERE p.gender IS NULL AND o.import_source IS NOT NULL AND o.first_login_at IS NULL AND o.first_invitation_at IS NULL AND p.id IN (SELECT public.pending_import_account_ids());
 RETURN jsonb_build_object('processed',done,'saved',saved,'skipped',0,'remaining',remaining,'total_pending',total_pending);
END $$;
CREATE OR REPLACE FUNCTION public.finalize_manual_pending_office(_actor uuid,_user uuid,_request uuid,_name text,_office text,_city text,_license text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
 IF NOT public.has_role(_actor,'super_admin') THEN RAISE EXCEPTION 'forbidden'; END IF;
 IF length(btrim(_office))<2 OR length(btrim(_name))<2 THEN RAISE EXCEPTION 'invalid name'; END IF;
 UPDATE public.profiles SET full_name=_name,city=nullif(_city,''),broker_license_number=nullif(_license,''),created_by_super_admin=true WHERE id=_user;
 IF NOT FOUND THEN RAISE EXCEPTION 'profile missing'; END IF;
 INSERT INTO public.admin_broker_onboarding(user_id,created_by,import_source,contact_status,imported_license_number,manual_request_id) VALUES(_user,_actor,'manual_office','pending_contact',nullif(_license,''),_request);
 INSERT INTO public.white_label_settings(user_id,agency_name) VALUES(_user,_office) ON CONFLICT(user_id) DO UPDATE SET agency_name=excluded.agency_name;
 INSERT INTO public.audit_logs(actor_id,action,target_table,target_id,details) VALUES(_actor,'super_admin.manual_pending_office','admin_broker_onboarding',_user,jsonb_build_object('request',_request));
END $$;
REVOKE ALL ON FUNCTION public.finalize_manual_pending_office(uuid,uuid,uuid,text,text,text,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.finalize_manual_pending_office(uuid,uuid,uuid,text,text,text,text) TO service_role;