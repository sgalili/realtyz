-- The old brand name (Realtyz / ריאלטיז / רילטיז) still appeared in saved greetings and templates.
-- Replace it with TORAFF everywhere a message is still to be sent, and greet by first name only.
CREATE OR REPLACE FUNCTION public._toraff_brand(_t text) RETURNS text LANGUAGE sql IMMUTABLE AS $$
  SELECT regexp_replace(regexp_replace(coalesce(_t, ''), 'מ(ריאלטיז|רילטיז)', 'מ־TORAFF', 'g'), '(realtyz|ריאלטיז|רילטיז)', 'TORAFF', 'gi')
$$;

ALTER TABLE public.speed_to_lead_settings
  ALTER COLUMN greeting_body SET DEFAULT 'היי {{name}}, זו ריטה, הסוכנת הדיגיטלית של TORAFF. קיבלתי את הפנייה שלך ואחזור אליך עם התאמות רלוונטיות בקרוב.';
UPDATE public.speed_to_lead_settings SET greeting_body = public._toraff_brand(greeting_body) WHERE greeting_body ~* '(realtyz|ריאלטיז|רילטיז)';
UPDATE public.speed_to_lead_settings SET followup_body = public._toraff_brand(followup_body) WHERE followup_body ~* '(realtyz|ריאלטיז|רילטיז)';
UPDATE public.quick_message_templates SET body = public._toraff_brand(body), title = public._toraff_brand(title) WHERE body ~* '(realtyz|ריאלטיז|רילטיז)' OR title ~* '(realtyz|ריאלטיז|רילטיז)';
UPDATE public.autopilot_queue SET message_content = public._toraff_brand(message_content) WHERE status = 'pending' AND message_content ~* '(realtyz|ריאלטיז|רילטיז)';

DROP FUNCTION public._toraff_brand(text);

-- Speed to lead: the greeting uses the lead's first name only.
CREATE OR REPLACE FUNCTION public.trigger_speed_to_lead()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  cfg public.speed_to_lead_settings;
  owner_id uuid;
  lead_name text;
  greeting text;
  followup text;
BEGIN
  owner_id := NEW.assigned_to;
  IF owner_id IS NULL OR NEW.phone_number IS NULL OR btrim(NEW.phone_number) = '' THEN
    RETURN NEW;
  END IF;

  SELECT * INTO cfg FROM public.speed_to_lead_settings WHERE user_id = owner_id;
  IF cfg.user_id IS NULL THEN
    RETURN NEW;
  END IF;

  lead_name := COALESCE(NULLIF(split_part(btrim(coalesce(NEW.full_name, '')), ' ', 1), ''), 'שלום');

  IF cfg.greeting_enabled THEN
    greeting := replace(cfg.greeting_body, '{{name}}', lead_name);
    INSERT INTO public.autopilot_queue (user_id, lead_id, message_content, template_id, scheduled_at)
    VALUES (owner_id, NEW.id, greeting, 'speed_to_lead_greeting', now());

    INSERT INTO public.interaction_activity_log (user_id, thread_key, platform, action_type, actor_type, actor_label, content, metadata)
    VALUES (owner_id, 'lead:' || NEW.id, 'whatsapp', 'automation', 'system', 'Speed to Lead', greeting,
            jsonb_build_object('lead_id', NEW.id, 'trigger', 'speed_to_lead_greeting'));
  END IF;

  IF cfg.followup_enabled THEN
    followup := replace(cfg.followup_body, '{{name}}', lead_name);
    INSERT INTO public.autopilot_queue (user_id, lead_id, message_content, template_id, scheduled_at)
    VALUES (owner_id, NEW.id, followup, 'speed_to_lead_followup',
            now() + make_interval(mins => cfg.followup_delay_minutes));

    INSERT INTO public.interaction_activity_log (user_id, thread_key, platform, action_type, actor_type, actor_label, content, metadata)
    VALUES (owner_id, 'lead:' || NEW.id, 'whatsapp', 'automation', 'system', 'Speed to Lead', followup,
            jsonb_build_object('lead_id', NEW.id, 'trigger', 'speed_to_lead_followup',
                               'scheduled_at', now() + make_interval(mins => cfg.followup_delay_minutes)));
  END IF;

  RETURN NEW;
END;
$fn$;
