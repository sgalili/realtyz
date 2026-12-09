CREATE OR REPLACE FUNCTION public.on_scheduled_item_calendar_sync()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  _action text := COALESCE(NEW.metadata->>'action_type', '');
  _disabled boolean := COALESCE(NEW.metadata->>'calendar_sync', '') = 'false';
BEGIN
  IF _action IN ('tour_reminder', 'tour_feedback') THEN
    RETURN NEW;
  END IF;
  IF TG_OP = 'INSERT' THEN
    IF NOT _disabled AND NEW.scheduled_for IS NOT NULL THEN
      PERFORM public.enqueue_calendar_autosync('scheduled_items', NEW.id);
    END IF;
    RETURN NEW;
  END IF;
  IF (OLD.metadata->>'calendar_sync') IS DISTINCT FROM (NEW.metadata->>'calendar_sync') THEN
    IF NOT _disabled OR NEW.google_event_id IS NOT NULL THEN
      PERFORM public.enqueue_calendar_autosync('scheduled_items', NEW.id);
    END IF;
  ELSIF NOT _disabled AND (
     OLD.scheduled_for IS DISTINCT FROM NEW.scheduled_for
     OR OLD.title IS DISTINCT FROM NEW.title
     OR OLD.content IS DISTINCT FROM NEW.content
     OR OLD.item_type IS DISTINCT FROM NEW.item_type
     OR OLD.status IS DISTINCT FROM NEW.status) THEN
    PERFORM public.enqueue_calendar_autosync('scheduled_items', NEW.id);
  END IF;
  RETURN NEW;
END;
$function$;