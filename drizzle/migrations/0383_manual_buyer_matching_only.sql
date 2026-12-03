CREATE OR REPLACE FUNCTION public.queue_buyer_search()
 RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
BEGIN
 -- Matching is fully manual: only the matching button creates search jobs.
 RETURN NEW;
END $function$;