CREATE OR REPLACE FUNCTION public.template_approval_service_window(_phone text, _phone_number_id text) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
 SELECT EXISTS (
 SELECT 1 FROM (SELECT payload FROM public.rita_whatsapp_status_inbox WHERE received_at > now()-interval '24 hours' ORDER BY received_at DESC LIMIT 100) i,
 LATERAL jsonb_array_elements(coalesce(i.payload->'entry','[]'::jsonb)) e,
 LATERAL jsonb_array_elements(coalesce(e->'changes','[]'::jsonb)) c,
 LATERAL jsonb_array_elements(coalesce(c->'value'->'messages','[]'::jsonb)) m
 WHERE c->>'field'='messages' AND c->'value'->'metadata'->>'phone_number_id'=_phone_number_id AND _phone_number_id ~ '^[0-9]+$'
 AND m->>'from'=_phone AND _phone ~ '^972[0-9]{8,9}$'
 AND CASE WHEN m->>'timestamp' ~ '^[0-9]{10}$' THEN to_timestamp((m->>'timestamp')::double precision) BETWEEN now()-interval '23 hours 55 minutes' AND now() ELSE false END
 );
$$;
REVOKE ALL ON FUNCTION public.template_approval_service_window(text,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.template_approval_service_window(text,text) TO service_role;
REVOKE ALL ON FUNCTION public.template_approval_service_window(text) FROM PUBLIC,anon,authenticated,service_role;