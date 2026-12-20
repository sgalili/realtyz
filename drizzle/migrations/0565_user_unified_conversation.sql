-- Super Admin users page: one conversation per user across every source, oldest first.
-- Rita chats (official WhatsApp transcript and the site/app chat), the app drawer, the public official WhatsApp
-- (before signup), Rita's own WhatsApp thread with the user (owner assistant lead in the user's workspace), and the
-- Super Admin's own CRM card for this person (official and personal lines, only in the caller's own workspace).
-- source: official | personal | site | voice | email. direction: in (from the user) | out (to the user).
-- sender: user | rita | admin. mode: auto | semi | off (null for the user's own messages).
CREATE OR REPLACE FUNCTION public.super_admin_user_conversation(_user_id uuid, _limit integer DEFAULT 800)
RETURNS TABLE(id text, at timestamptz, source text, direction text, sender text, mode text, content text, media jsonb, meta jsonb, delivery text)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
#variable_conflict use_column
DECLARE me uuid := auth.uid(); digits text; tail text;
BEGIN
 IF me IS NULL OR NOT public.has_role(me, 'super_admin'::app_role) THEN RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501'; END IF;
 SELECT regexp_replace(coalesce(p.phone, ''), '\D', '', 'g') INTO digits FROM public.profiles p WHERE p.id = _user_id;
 digits := coalesce(digits, '');
 IF digits LIKE '0%' THEN digits := '972' || substr(digits, 2); END IF;
 tail := CASE WHEN length(digits) >= 9 THEN right(digits, 9) ELSE NULL END;
 RETURN QUERY
 SELECT * FROM (
  -- Rita chats: the official WhatsApp transcript and the site/app chat.
  SELECT 'r:' || m.id::text AS mid, m.created_at AS mat,
         CASE WHEN m.channel = 'email' THEN 'email' WHEN s.channel = 'whatsapp' THEN 'official' WHEN s.channel ILIKE '%voice%' THEN 'voice' ELSE 'site' END AS msource,
         CASE WHEN m.role = 'user' THEN 'in' ELSE 'out' END AS mdirection,
         CASE m.role WHEN 'user' THEN 'user' WHEN 'admin' THEN 'admin' ELSE 'rita' END AS msender,
         CASE m.role WHEN 'user' THEN NULL WHEN 'admin' THEN 'off' ELSE 'auto' END::text AS mmode,
         m.content AS mcontent, m.media AS mmedia, NULL::jsonb AS mmeta, m.delivery_status AS mdelivery
    FROM public.rita_live_sessions s JOIN public.rita_live_messages m ON m.session_id = s.id
   WHERE s.user_id = _user_id AND m.role IN ('user', 'assistant', 'admin')
  UNION ALL
  -- Rita inside the app (drawer). A ready message we sent by hand counts as semi automatic; a scheduled one as automatic.
  SELECT 'd:' || h.id::text, h.created_at,
         CASE WHEN coalesce(h.payload->>'voice', '') = 'true' OR coalesce(h.payload->>'source', '') ILIKE '%voice%' THEN 'voice' ELSE 'site' END,
         CASE WHEN h.role = 'user' THEN 'in' ELSE 'out' END,
         CASE WHEN h.role = 'user' THEN 'user' ELSE 'rita' END,
         CASE WHEN h.role = 'user' THEN NULL WHEN h.payload->>'source' = 'rita_engage' AND coalesce(h.payload->>'scheduled', 'false') <> 'true' THEN 'semi' ELSE 'auto' END,
         h.content, NULL::jsonb, NULL::jsonb, NULL::text
    FROM public.ai_drawer_history h
   WHERE h.user_id = _user_id AND h.role IN ('user', 'assistant')
  UNION ALL
  -- The public official WhatsApp (a number before it became an account): the message and Rita's reply.
  SELECT 'v:' || v.message_id, v.created_at, 'official', 'in', 'user', NULL::text, v.content, NULL::jsonb, NULL::jsonb, NULL::text
    FROM public.visitor_whatsapp_messages v WHERE tail IS NOT NULL AND right(regexp_replace(v.phone, '\D', '', 'g'), 9) = tail
  UNION ALL
  SELECT 'vr:' || v.message_id, v.created_at + interval '1 second', 'official', 'out', 'rita', 'auto', v.reply, NULL::jsonb, NULL::jsonb, NULL::text
    FROM public.visitor_whatsapp_messages v WHERE tail IS NOT NULL AND right(regexp_replace(v.phone, '\D', '', 'g'), 9) = tail AND btrim(coalesce(v.reply, '')) <> ''
  UNION ALL
  -- Rita's WhatsApp thread with the user as owner (the assistant lead in the user's own workspace), and my own CRM card
  -- for this person (my workspace only). The line comes from the provider; Green API rows are the personal line.
  SELECT 'm:' || x.id::text, x.created_at,
         CASE WHEN coalesce(x.metadata->>'provider', '') ~* 'green|personal' OR coalesce(x.channel, '') ~* 'personal' THEN 'personal' ELSE 'official' END,
         CASE WHEN x.direction = 'inbound' THEN 'in' ELSE 'out' END,
         CASE WHEN x.direction = 'inbound' THEN 'user' WHEN x.sender_type = 'ai' OR coalesce(x.ai_assisted, false) THEN 'rita' ELSE 'admin' END,
         CASE WHEN x.direction = 'inbound' THEN NULL
              WHEN coalesce(x.metadata->>'rita_mode', '') IN ('auto', 'semi', 'off') THEN x.metadata->>'rita_mode'
              WHEN coalesce(x.metadata->>'ai_assisted', 'false') = 'true' OR x.metadata ? 'rita_action_id' OR x.metadata ? 'approved_by' THEN 'semi'
              WHEN x.sender_type = 'ai' OR coalesce(x.ai_assisted, false) THEN 'auto' ELSE 'off' END,
         coalesce(x.content, ''), NULL::jsonb,
         jsonb_strip_nulls(jsonb_build_object('raw', x.metadata->'raw', 'message_type', x.metadata->>'message_type', 'media_url', x.metadata->>'media_url', 'owner_thread', x.owner_thread)),
         x.metadata->>'status'
    FROM (
      SELECT g.*, true AS owner_thread FROM public.messages g JOIN public.leads l ON l.id = g.lead_id
       WHERE l.assigned_to = _user_id AND l.preferences->>'owner_assistant_thread' = 'true'
      UNION ALL
      SELECT g.*, false FROM public.messages g JOIN public.leads l ON l.id = g.lead_id
       WHERE tail IS NOT NULL AND l.workspace_owner_id = me AND right(regexp_replace(coalesce(l.phone_number, ''), '\D', '', 'g'), 9) = tail
    ) x
   WHERE coalesce(x.platform, 'whatsapp') ILIKE '%whatsapp%' AND btrim(coalesce(x.content, '')) <> ''
  UNION ALL
  -- My personal WhatsApp line (Green API) with this number: the campaign reply engine says the mode and the identity.
  SELECT 'p:' || pl.id::text, coalesce(pl.provider_timestamp, pl.created_at), 'personal',
         CASE WHEN pl.direction = 'in' THEN 'in' ELSE 'out' END,
         CASE WHEN pl.direction = 'in' THEN 'user' WHEN r.identity = 'rita' THEN 'rita' ELSE 'admin' END,
         CASE WHEN pl.direction = 'in' THEN NULL WHEN r.mode = 'autopilot' THEN 'auto' WHEN r.mode = 'semi' THEN 'semi' ELSE 'off' END,
         coalesce(pl.body, ''), NULL::jsonb, NULL::jsonb, NULL::text
    FROM (SELECT DISTINCT ON (q.external_id, q.direction) q.* FROM public.personal_whatsapp_message_log q
           WHERE tail IS NOT NULL AND q.workspace_owner_id = me AND q.chat_id = '972' || tail || '@c.us' AND q.direction IN ('in', 'out')
           ORDER BY q.external_id, q.direction, q.created_at) pl
    LEFT JOIN LATERAL (SELECT c.identity, c.mode FROM public.personal_wa_campaign_replies c
                        WHERE c.workspace_owner_id = me AND c.provider_id = pl.external_id LIMIT 1) r ON true
   WHERE btrim(coalesce(pl.body, '')) <> ''
 ) feed
 WHERE feed.mat IS NOT NULL
 ORDER BY feed.mat DESC
 LIMIT greatest(1, least(coalesce(_limit, 800), 2000));
END $$;
REVOKE ALL ON FUNCTION public.super_admin_user_conversation(uuid, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.super_admin_user_conversation(uuid, integer) TO authenticated;

INSERT INTO public.deploy_migrations_applied(name) VALUES ('20261220080010_user_unified_conversation') ON CONFLICT DO NOTHING;
