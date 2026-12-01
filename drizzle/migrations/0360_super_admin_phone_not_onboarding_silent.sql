CREATE OR REPLACE FUNCTION public.admin_onboarding_recipient_silent(_phone text)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
 SELECT EXISTS(SELECT 1 FROM public.admin_broker_onboarding o JOIN public.profiles p ON p.id=o.user_id WHERE o.first_login_at IS NULL AND regexp_replace(p.phone,'\D','','g') IN (regexp_replace(_phone,'\D','','g'), '0'||right(regexp_replace(_phone,'\D','','g'),9), '972'||right(regexp_replace(_phone,'\D','','g'),9)))
 AND NOT EXISTS(SELECT 1 FROM public.profiles sp JOIN public.user_roles r ON r.user_id=sp.id AND r.role='super_admin' WHERE right(regexp_replace(sp.phone,'\D','','g'),9)=right(regexp_replace(_phone,'\D','','g'),9) AND length(regexp_replace(_phone,'\D','','g'))>=9);
$function$;