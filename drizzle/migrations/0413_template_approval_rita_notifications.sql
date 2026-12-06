CREATE UNIQUE INDEX notifications_template_approval_once ON public.notifications ((delivery_result->>'template_id')) WHERE event_type='template_approved';
CREATE OR REPLACE FUNCTION public.notify_custom_wa_template_approval() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE female boolean; notice text;
BEGIN
 IF NEW.status <> 'APPROVED' OR NEW.name NOT LIKE 'toraff_campaign_%' THEN RETURN NEW; END IF;
 IF TG_OP='UPDATE' THEN IF OLD.status='APPROVED' THEN RETURN NEW; END IF; END IF;
 SELECT coalesce(lower(gender::text) IN ('female','f','woman','אישה','נקבה'),false) INTO female FROM public.profiles WHERE id=NEW.owner_user_id;
 notice := 'ריטה: התבנית שלך אושרה על ידי Meta והיא מוכנה לשליחה. ' || CASE WHEN coalesce(female,false) THEN 'תוכלי לבחור בה בקמפיין WhatsApp.' ELSE 'תוכל לבחור בה בקמפיין WhatsApp.' END;
 INSERT INTO public.notifications(user_id,event_type,title,body,deep_link,channel,delivered,delivery_result)
 VALUES(NEW.owner_user_id,'template_approved','ריטה · התבנית אושרה',notice,'/campaigns?tab=broadcast&channel=whatsapp','in_app',false,jsonb_build_object('template_id',NEW.id::text,'template_name',NEW.name,'whatsapp_status','pending','attempts',0)) ON CONFLICT DO NOTHING;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.notify_custom_wa_template_approval() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.notify_custom_wa_template_approval() TO service_role;
CREATE TRIGGER custom_wa_template_approved AFTER INSERT OR UPDATE OF status ON public.wa_message_templates FOR EACH ROW EXECUTE FUNCTION public.notify_custom_wa_template_approval();
CREATE OR REPLACE FUNCTION public.template_approval_service_window(_phone text) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
 SELECT EXISTS (
 SELECT 1 FROM (SELECT payload FROM public.rita_whatsapp_status_inbox WHERE received_at > now()-interval '24 hours' ORDER BY received_at DESC LIMIT 100) i,
 LATERAL jsonb_array_elements(coalesce(i.payload->'entry','[]'::jsonb)) e,
 LATERAL jsonb_array_elements(coalesce(e->'changes','[]'::jsonb)) c,
 LATERAL jsonb_array_elements(coalesce(c->'value'->'messages','[]'::jsonb)) m
 WHERE c->>'field'='messages' AND m->>'from'=_phone AND _phone ~ '^972[0-9]{8,9}$'
 AND CASE WHEN m->>'timestamp' ~ '^[0-9]{10}$' THEN to_timestamp((m->>'timestamp')::double precision) BETWEEN now()-interval '23 hours 55 minutes' AND now() ELSE false END
 );
$$;
REVOKE ALL ON FUNCTION public.template_approval_service_window(text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.template_approval_service_window(text) TO service_role;