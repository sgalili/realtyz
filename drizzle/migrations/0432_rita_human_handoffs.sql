CREATE TABLE public.rita_human_handoffs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  dedupe_key text NOT NULL UNIQUE,
  source_channel text NOT NULL,
  workspace_owner_id uuid,
  lead_id uuid,
  requester_name text,
  requester_phone text,
  summary text NOT NULL DEFAULT '',
  required_action text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT 'open',
  whatsapp_result jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.rita_human_handoffs TO authenticated;
GRANT ALL ON public.rita_human_handoffs TO service_role;
ALTER TABLE public.rita_human_handoffs ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Super admins read handoffs" ON public.rita_human_handoffs FOR SELECT TO authenticated USING (public.has_role(auth.uid(), 'super_admin'));

CREATE OR REPLACE FUNCTION public.rita_request_human_handoff(_key text, _channel text, _workspace uuid, _lead uuid, _name text, _phone text, _summary text, _action text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  h public.rita_human_handoffs;
  digits text := regexp_replace(coalesce(_phone, ''), '\D', '', 'g');
  wa text;
  who text := coalesce(nullif(btrim(_name), ''), 'לקוח ללא שם');
  body text;
  sa record;
  admins jsonb := '[]'::jsonb;
  channel_label text := CASE _channel WHEN 'phone' THEN 'שיחת טלפון' WHEN 'whatsapp' THEN 'וואטסאפ' WHEN 'sidebar' THEN 'צ׳אט ריטה' WHEN 'sms' THEN 'SMS' ELSE coalesce(_channel, 'ערוץ') END;
BEGIN
  IF digits LIKE '0%' THEN digits := '972' || substr(digits, 2); END IF;
  wa := CASE WHEN length(digits) >= 9 THEN 'https://wa.me/' || digits ELSE NULL END;
  INSERT INTO public.rita_human_handoffs(dedupe_key, source_channel, workspace_owner_id, lead_id, requester_name, requester_phone, summary, required_action)
  VALUES (_key, coalesce(_channel, 'unknown'), _workspace, _lead, who, nullif(digits, ''), left(coalesce(_summary, ''), 3000), left(coalesce(_action, ''), 500))
  ON CONFLICT (dedupe_key) DO NOTHING RETURNING * INTO h;
  IF h.id IS NULL THEN
    SELECT * INTO h FROM public.rita_human_handoffs WHERE dedupe_key = _key;
    RETURN jsonb_build_object('id', h.id, 'created', false);
  END IF;
  body := concat_ws(E'\n',
    '🙋 בקשה לנציג אנושי (' || channel_label || ')',
    '👤 ' || who,
    CASE WHEN digits <> '' THEN '📱 ' || digits END,
    CASE WHEN wa IS NOT NULL THEN '💬 וואטסאפ: ' || wa END,
    '📝 תקציר: ' || coalesce(nullif(left(_summary, 600), ''), 'אין תקציר'),
    '✅ נדרש: ' || coalesce(nullif(_action, ''), 'ליצור קשר עם הלקוח בהקדם'));
  FOR sa IN SELECT DISTINCT ur.user_id, p.phone FROM public.user_roles ur LEFT JOIN public.profiles p ON p.id = ur.user_id WHERE ur.role = 'super_admin' LOOP
    INSERT INTO public.notifications(user_id, lead_id, event_type, title, body, deep_link, channel)
    VALUES (sa.user_id, NULL, 'human_handoff', 'בקשה לנציג אנושי: ' || who, body, '/command-center', 'in_app');
    INSERT INTO public.scheduled_items(user_id, workspace_owner_id, title, content, item_type, channel, status, scheduled_for, metadata)
    VALUES (sa.user_id, sa.user_id, 'חזרה לנציג אנושי · ' || who,
      body || E'\n\nהוראות: 1. ליצור קשר בוואטסאפ או בטלפון. 2. לעדכן בציר הזמן של הלקוח מה סוכם. 3. לסמן את המטלה כבוצעה.',
      'task', 'phone', 'pending', now(),
      jsonb_build_object('action_type', 'call', 'priority', 'high', 'handoff_id', h.id, 'handoff_lead_id', _lead, 'handoff_workspace_id', _workspace, 'requester_phone', digits, 'whatsapp_link', wa));
    admins := admins || jsonb_build_array(jsonb_build_object('id', sa.user_id, 'phone', sa.phone));
  END LOOP;
  IF _lead IS NOT NULL AND _workspace IS NOT NULL THEN
    INSERT INTO public.interaction_activity_log(user_id, workspace_owner_id, thread_key, platform, action_type, actor_type, actor_label, content, metadata)
    VALUES (_workspace, _workspace, 'lead:' || _lead, CASE WHEN _channel = 'phone' THEN 'phone' ELSE 'whatsapp' END, 'human_handoff', 'ai_agent', 'ריטה',
      'הלקוח ביקש נציג אנושי (' || channel_label || '). תקציר: ' || coalesce(nullif(left(_summary, 600), ''), 'אין תקציר') || E'\nסטטוס: הועבר לטיפול נציג, ממתין ליצירת קשר.',
      jsonb_build_object('lead_id', _lead, 'handoff_id', h.id, 'status', 'open', 'requested_at', h.created_at));
  END IF;
  RETURN jsonb_build_object('id', h.id, 'created', true, 'body', body, 'admins', admins);
END $$;
REVOKE ALL ON FUNCTION public.rita_request_human_handoff(text, text, uuid, uuid, text, text, text, text) FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.rita_request_human_handoff(text, text, uuid, uuid, text, text, text, text) TO service_role;