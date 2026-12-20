-- The name Yad2's WhatsApp switchboard gives in its reply (the person the inquiry is forwarded to).
-- Saved per broker next to the main name, never over it. Used as a matching alias only when trusted,
-- fills the main name only when we have no real name, and flags a clearly different person for review.

CREATE TABLE IF NOT EXISTS public.broker_wa_reply_names (
  broker_id uuid NOT NULL,
  name_key text NOT NULL,            -- broker_name_tokens(name) joined by spaces
  name text NOT NULL,
  first_seen_at timestamptz NOT NULL DEFAULT now(),
  seen_at timestamptz NOT NULL DEFAULT now(),
  event_id uuid,                     -- broker_wa_scanner_events.id of the latest reply with this name
  job_id uuid,                       -- broker_wa_scanner_jobs.id it was matched to
  evidence text NOT NULL CHECK (evidence IN ('request','phone','name','history')),
  trusted boolean NOT NULL DEFAULT false,   -- matched by our request or the saved number, with nothing pointing to another broker
  review_state text CHECK (review_state IN ('pending','kept','renamed')),
  confirmed_at timestamptz,
  confirmed_by uuid,
  PRIMARY KEY (broker_id, name_key)
);
ALTER TABLE public.broker_wa_reply_names ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS wa_reply_names_super_admin_read ON public.broker_wa_reply_names;
CREATE POLICY wa_reply_names_super_admin_read ON public.broker_wa_reply_names FOR SELECT TO authenticated USING (public.has_role(auth.uid(),'super_admin'));
REVOKE INSERT, UPDATE, DELETE ON public.broker_wa_reply_names FROM anon, authenticated;

-- 1. The person name in a Yad2 reply, or NULL. Links and phone numbers are removed first; only a labeled name
-- ("שם: ...", "איש קשר: ..."), "קשר עם ..." or "הועברה ל..." counts, cut at the first word that is not part of a name.
CREATE OR REPLACE FUNCTION public.scanner_reply_name(_text text)
RETURNS text LANGUAGE plpgsql IMMUTABLE SET search_path=public AS $$
DECLARE t text; c text; w text; words text[] := '{}';
  role constant text := '(?:המפרסמת|המפרסם|מפרסמת|מפרסם|המתווכת|המתווך|מתווכת|מתווך|הסוכנת|הסוכן|סוכנת|סוכן|איש הקשר|איש קשר|אשת הקשר|אשת קשר|הנציגה|הנציג|נציגה|נציג)';
  stop constant text[] := ARRAY['משרד','המשרד','שיחזור','יחזור','תחזור','שתחזור','יצור','ייצור','תיצור','יחזרו','אליך','אלייך','אליכם','בהקדם','בקרוב',
    'המודעה','מודעה','למודעה','הנכס','נכס','הדירה','דירה','שלך','שלכם','פרטיך','הפרטים','פנייתך','הפנייה','הפניה','פנייה','פניה','תודה','שלום','היי','הי',
    'יד2','yad2','וואטסאפ','ווטסאפ','whatsapp','טלפון','בטלפון','נייד','מספר','במספר','שמספרו','שמספרה','לחץ','לחצו','כאן','הקישור','קישור','ניתן','אפשר',
    'ישירות','עם','אל','של','את','על','זה','זו','הוא','היא','אנחנו','אני','צוות','שירות','לקוחות','בברכה','יום','טוב','ערב','בוקר','נעים','תוכל','תוכלי',
    'תוכלו','ליצור','קשר','בכל','שאלה','ואם','או','גם','מטעם','ממשרד','מחברת','חברת','בע','בעמ','נדלן','תיווך','ותיווך','השקעות','נכסים','מתווך','מתווכת',
    'המתווך','המתווכת','סוכן','סוכנת','מפרסם','המפרסם','name','contact','phone','agent','broker','office'];
BEGIN
 t := coalesce(_text,'');
 t := regexp_replace(t, '(https?://|www\.|wa\.me/)\S+', ' ', 'gi');
 t := regexp_replace(t, '\+?\d[\d\s.\-]{6,}\d', ' ', 'g');
 t := regexp_replace(t, '[*_~]', '', 'g');
 c := substring(t from '(?:שם(?:\s+' || role || ')?|' || role || '|[Nn]ame|[Cc]ontact)\s*[:：]\s*([^\n,.!?;:|()]+)');
 IF c IS NULL THEN c := substring(t from '(?:קשר|לדבר|לשוחח|להתחבר)\s+(?:ישירות\s+)?(?:עם|אל)\s+([^\n,.!?;:|()]+)'); END IF;
 IF c IS NULL THEN c := substring(t from 'הועבר(?:ה)?\s+(?:אל\s+|ל)([^\n,.!?;:|()]+)'); END IF;
 IF c IS NULL THEN RETURN NULL; END IF;
 c := regexp_replace(c, '^\s*' || role || '\s+', '');
 c := regexp_replace(c, '^\s*(?:מפרסם|מפרסמת|מתווך|מתווכת|סוכן|סוכנת|נציג|נציגה)\s+', '');
 IF c ~ '^\s*["״“”]' THEN c := coalesce(substring(c from '^\s*["״“”]([^"״“”]+)'), c); END IF;
 FOREACH w IN ARRAY regexp_split_to_array(btrim(c), '\s+') LOOP
  w := btrim(w, '"''׳״-');
  EXIT WHEN w = '' OR lower(w) = ANY(stop) OR w !~ '^[א-תA-Za-z][א-תA-Za-z''"׳״-]*$' OR cardinality(words) >= 3;
  words := words || w;
 END LOOP;
 IF cardinality(words) = 0 OR length(array_to_string(words,' ')) < 2 THEN RETURN NULL; END IF;
 RETURN left(array_to_string(words,' '), 60);
END $$;
REVOKE ALL ON FUNCTION public.scanner_reply_name(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.scanner_reply_name(text) TO authenticated, service_role;

-- 2. "No real name": empty, only the office/agency name, digits, or a generic word (מתווך, משרד, ללא שם ...).
CREATE OR REPLACE FUNCTION public.broker_name_is_placeholder(_name text, _office text)
RETURNS boolean LANGUAGE sql IMMUTABLE SET search_path=public AS $$
 WITH n AS (SELECT public.broker_name_tokens(_name) t, public.broker_name_tokens(_office) o)
 SELECT cardinality(t) = 0
   OR (cardinality(o) > 0 AND t <@ o)
   OR NOT EXISTS(SELECT 1 FROM unnest(t) x WHERE x !~ '^[0-9]+$' AND NOT x = ANY(ARRAY['מתווך','מתווכת','מתווכים','סוכן','סוכנת','נדל','ן','נדלן','תיווך',
     'משרד','ללא','שם','בלי','broker','agent','realtor','office','יד2','yad2','לקוח','משתמש','user','test','בדיקה','חברה','בע','מ','נכסים','השקעות','מפרסם','פרטי','unknown']))
 FROM n
$$;

-- 3. The broker name check used by the matcher and the save: the main name, or a trusted saved alias
-- (confirmed by a Super Admin, or seen in a reply matched by our request or the saved number and not waiting for review).
-- Alias words that are only the office name never count.
CREATE OR REPLACE FUNCTION public.scanner_reply_names_broker_flexible(_text text, _broker uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT coalesce((SELECT EXISTS(SELECT 1 FROM unnest(public.broker_name_tokens(p.full_name)) x
     WHERE length(x)>=3 AND position(x IN lower(coalesce(_text,'')))>0)
   FROM public.profiles p WHERE p.id=_broker),false)
  OR EXISTS(SELECT 1 FROM public.broker_wa_reply_names a CROSS JOIN LATERAL unnest(public.broker_name_tokens(a.name)) x
     WHERE a.broker_id=_broker AND (a.confirmed_at IS NOT NULL OR (a.trusted AND a.review_state IS DISTINCT FROM 'pending'))
       AND length(x)>=3 AND position(x IN lower(coalesce(_text,'')))>0
       AND NOT x = ANY(coalesce((SELECT public.broker_name_tokens(w.agency_name) FROM public.white_label_settings w WHERE w.user_id=_broker LIMIT 1),'{}')))
$$;
REVOKE ALL ON FUNCTION public.scanner_reply_names_broker_flexible(text,uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.scanner_reply_names_broker_flexible(text,uuid) TO service_role;

-- 4. Save the reply name for the broker the reply was matched to. Never fails the reply save.
CREATE OR REPLACE FUNCTION public.record_broker_wa_reply_name(_broker uuid, _text text, _event uuid, _job uuid, _actor uuid, _evidence text, _trusted boolean)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE nm text; k text; cur text; locked text; office text; ours text[]; theirs text[]; placeholder boolean; different boolean;
BEGIN
 nm := public.scanner_reply_name(_text);
 IF nm IS NULL OR _broker IS NULL THEN RETURN; END IF;
 theirs := public.broker_name_tokens(nm);
 k := array_to_string(theirs,' ');
 IF k = '' THEN RETURN; END IF;
 SELECT p.full_name, p.locked_broker_name INTO cur, locked FROM public.profiles p WHERE p.id=_broker;
 IF NOT FOUND THEN RETURN; END IF;
 SELECT w.agency_name INTO office FROM public.white_label_settings w WHERE w.user_id=_broker LIMIT 1;
 ours := public.broker_name_tokens(cur);
 placeholder := locked IS NULL AND public.broker_name_is_placeholder(cur, office);
 -- Clearly another person: our name is a real person name (two words or more) and no word is shared.
 different := NOT placeholder
   AND (SELECT count(*) FROM unnest(ours) x WHERE length(x)>=2) >= 2
   AND NOT EXISTS(SELECT 1 FROM unnest(theirs) x WHERE length(x)>=2 AND x = ANY(ours));
 INSERT INTO public.broker_wa_reply_names AS a(broker_id,name_key,name,event_id,job_id,evidence,trusted,review_state)
  VALUES(_broker,k,nm,_event,_job,CASE WHEN _evidence IN ('request','phone','name','history') THEN _evidence ELSE 'name' END,coalesce(_trusted,false),
    CASE WHEN different THEN 'pending' END)
  ON CONFLICT (broker_id,name_key) DO UPDATE SET name=excluded.name, seen_at=now(), event_id=excluded.event_id, job_id=excluded.job_id,
    evidence=CASE WHEN excluded.trusted AND NOT a.trusted THEN excluded.evidence ELSE a.evidence END,
    trusted=a.trusted OR excluded.trusted;
 -- No real name yet: the reply name becomes the main name (only from a trusted match), logged in audit.
 IF placeholder AND coalesce(_trusted,false) AND k <> array_to_string(ours,' ') THEN
  UPDATE public.profiles SET full_name=nm WHERE id=_broker AND full_name IS NOT DISTINCT FROM cur AND locked_broker_name IS NULL;
  IF FOUND THEN
   UPDATE public.broker_wa_reply_names SET review_state='renamed', confirmed_at=now() WHERE broker_id=_broker AND name_key=k;
   INSERT INTO public.audit_logs(actor_id,action,target_table,target_id,details)
    VALUES(_actor,'system.broker_name_from_yad2_reply','profiles',_broker::text,jsonb_build_object('old_name',cur,'new_name',nm,'reply_event',_event,'scanner_job',_job,'evidence',_evidence));
  END IF;
 END IF;
EXCEPTION WHEN others THEN
 RAISE WARNING 'record_broker_wa_reply_name failed: %', SQLERRM;
END $$;
REVOKE ALL ON FUNCTION public.record_broker_wa_reply_name(uuid,text,uuid,uuid,uuid,text,boolean) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.record_broker_wa_reply_name(uuid,text,uuid,uuid,uuid,text,boolean) TO service_role;

-- 5. The reply save records the name of every matched reply (verify-only checks included), with the evidence it was matched by.
DO $$ DECLARE fn text; anchor constant text := ' IF j.verify_only THEN';
  call constant text := ' PERFORM public.record_broker_wa_reply_name(j.broker_id, e.reply_text, e.id, j.id, j.created_by, CASE WHEN strong THEN ''request'' WHEN pj THEN ''phone'' ELSE ''name'' END, (strong OR pj) AND NOT p_other AND NOT n_other);'||chr(10);
BEGIN
 fn := pg_get_functiondef('public.complete_broker_wa_scanner_reply(uuid,uuid,text,text)'::regprocedure);
 IF position('record_broker_wa_reply_name' in fn)=0 THEN
  IF position(anchor in fn)=0 OR position('strong' in fn)=0 OR position('p_other' in fn)=0 THEN RAISE EXCEPTION 'unexpected_complete_reply_definition'; END IF;
  EXECUTE replace(fn, anchor, call || anchor);
 END IF;
END $$;

-- 6. Names from replies already saved (the last 90 days). Trusted only when the reply named our request.
SELECT public.record_broker_wa_reply_name(j.broker_id, e.reply_text, e.id, j.id, j.created_by,
  CASE WHEN (coalesce(e.quoted_id,'')<>'' AND e.quoted_id=j.provider_message_id) THEN 'request' ELSE 'history' END,
  (coalesce(e.quoted_id,'')<>'' AND e.quoted_id=j.provider_message_id))
FROM public.broker_wa_scanner_events e JOIN public.broker_wa_scanner_jobs j ON j.id=e.job_id
WHERE e.status='completed' AND e.reply_text IS NOT NULL AND e.created_at > now()-interval '90 days'
ORDER BY e.created_at;

-- 7. For the cards and lists: the latest WhatsApp name per broker that adds something to the main name (one waiting for review first).
CREATE OR REPLACE FUNCTION public.get_broker_wa_reply_names(_ids uuid[])
RETURNS TABLE(broker_id uuid, name text, name_key text, seen_at timestamptz, review_state text, alias_ok boolean)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public AS $$
BEGIN
 IF NOT public.has_role(auth.uid(),'super_admin') THEN RAISE EXCEPTION 'forbidden' USING ERRCODE='42501'; END IF;
 RETURN QUERY SELECT DISTINCT ON (a.broker_id) a.broker_id, a.name, a.name_key, a.seen_at, a.review_state,
   (a.confirmed_at IS NOT NULL OR (a.trusted AND a.review_state IS DISTINCT FROM 'pending'))
  FROM public.broker_wa_reply_names a JOIN public.profiles p ON p.id=a.broker_id
  WHERE a.broker_id = ANY(_ids[1:1000]) AND NOT (public.broker_name_tokens(a.name) <@ public.broker_name_tokens(p.full_name))
  ORDER BY a.broker_id, (a.review_state='pending') DESC NULLS LAST, a.seen_at DESC;
END $$;
REVOKE ALL ON FUNCTION public.get_broker_wa_reply_names(uuid[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_broker_wa_reply_names(uuid[]) TO authenticated;

-- 8. Super Admin decision on a flagged name: 'rename' sets it as the main name, 'keep' keeps ours and confirms the alias. Audited.
CREATE OR REPLACE FUNCTION public.resolve_broker_wa_reply_name(_broker uuid, _name_key text, _action text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE me uuid := auth.uid(); a public.broker_wa_reply_names; old text; locked text;
BEGIN
 IF NOT public.has_role(me,'super_admin') OR EXISTS(SELECT 1 FROM public.demo_view_accounts WHERE user_id=me) THEN RAISE EXCEPTION 'forbidden' USING ERRCODE='42501'; END IF;
 IF _action NOT IN ('rename','keep') THEN RAISE EXCEPTION 'invalid_action'; END IF;
 SELECT * INTO a FROM public.broker_wa_reply_names WHERE broker_id=_broker AND name_key=_name_key FOR UPDATE;
 IF NOT FOUND THEN RETURN jsonb_build_object('ok',false,'error','not_found'); END IF;
 IF _action='rename' THEN
  SELECT full_name, locked_broker_name INTO old, locked FROM public.profiles WHERE id=_broker FOR UPDATE;
  IF locked IS NOT NULL THEN RETURN jsonb_build_object('ok',false,'error','name_locked'); END IF;
  UPDATE public.profiles SET full_name=a.name WHERE id=_broker;
 END IF;
 UPDATE public.broker_wa_reply_names SET review_state=CASE WHEN _action='rename' THEN 'renamed' ELSE 'kept' END, confirmed_at=now(), confirmed_by=me
  WHERE broker_id=_broker AND name_key=_name_key;
 INSERT INTO public.audit_logs(actor_id,action,target_table,target_id,details)
  VALUES(me, CASE WHEN _action='rename' THEN 'super_admin.broker_name_from_whatsapp' ELSE 'super_admin.broker_whatsapp_alias_kept' END,
   'profiles', _broker::text, jsonb_build_object('whatsapp_name',a.name,'old_name',old,'reply_event',a.event_id));
 RETURN jsonb_build_object('ok',true);
END $$;
REVOKE ALL ON FUNCTION public.resolve_broker_wa_reply_name(uuid,text,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.resolve_broker_wa_reply_name(uuid,text,text) TO authenticated;

INSERT INTO public.deploy_migrations_applied(name) VALUES ('20261220060000_broker_wa_reply_name') ON CONFLICT DO NOTHING;
