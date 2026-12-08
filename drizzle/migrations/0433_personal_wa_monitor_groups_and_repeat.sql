ALTER TABLE public.wa_group_monitor_rules ADD COLUMN IF NOT EXISTS group_ids text[] NOT NULL DEFAULT '{}';
CREATE OR REPLACE FUNCTION public.shift_personal_wa_batch(_owner uuid, _instance text, _batch uuid, _offset_minutes integer) RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$ DECLARE n integer; BEGIN
IF _offset_minutes < 0 OR _offset_minutes > 60*24*60 THEN RAISE EXCEPTION 'invalid_offset'; END IF;
UPDATE public.campaign_activity_queue SET scheduled_for = scheduled_for + make_interval(mins => _offset_minutes)
 WHERE workspace_owner_id=_owner AND wa_instance_id=_instance AND payload->>'wa_batch'=_batch::text AND status='pending';
GET DIAGNOSTICS n = ROW_COUNT; RETURN n; END $$;
REVOKE ALL ON FUNCTION public.shift_personal_wa_batch(uuid,text,uuid,integer) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.shift_personal_wa_batch(uuid,text,uuid,integer) TO service_role;