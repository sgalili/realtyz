// Keeps TORAFF in step with every connected personal WhatsApp: the webhook brings messages as they happen,
// and every few minutes the latest messages of each connected number are read again, so nothing missed is lost
// (a webhook that failed, a phone that was offline). Each message is also tied to the client with that number.
type Admin = any;

const digitsOf = (chatId: string | null | undefined) => String(chatId ?? '').split('@')[0]!.replace(/\D/g, '');

/** The client (lead) of this workspace whose phone ends with the same 9 digits as the chat; null when none or several. */
export async function leadForChat(admin: Admin, owner: string, chatId: string | null | undefined, cache?: Map<string, string | null>): Promise<string | null> {
  if (!chatId || !chatId.endsWith('@c.us')) return null;
  const tail = digitsOf(chatId).slice(-9);
  if (tail.length < 9) return null;
  const key = `${owner}:${tail}`;
  if (cache?.has(key)) return cache.get(key)!;
  const { data } = await admin.from('leads').select('id,phone_number').eq('workspace_owner_id', owner).ilike('phone_number', `%${tail.slice(-7)}%`).limit(20);
  const hits = ((data ?? []) as { id: string; phone_number: string | null }[]).filter(l => (l.phone_number ?? '').replace(/\D/g, '').endsWith(tail));
  const id = hits.length === 1 ? hits[0]!.id : null;
  cache?.set(key, id);
  return id;
}

import { greenDownloadUrl, storeWaMedia, waMediaKind } from './personalWaMedia.ts';

type GreenMessage = { downloadUrl?: string; mimeType?: string; fileName?: string; idMessage?: string; timestamp?: number; typeMessage?: string; chatId?: string; senderId?: string; senderName?: string; textMessage?: string; caption?: string; extendedTextMessage?: { text?: string }; sendByApi?: boolean; statusMessage?: string };

async function readLast(instance: string, token: string, kind: 'lastIncomingMessages' | 'lastOutgoingMessages', minutes: number): Promise<GreenMessage[] | null> {
  try {
    const r = await fetch(`https://api.green-api.com/waInstance${instance}/${kind}/${token}?minutes=${minutes}`, { signal: AbortSignal.timeout(20000) });
    if (!r.ok) return null;
    const j = await r.json();
    return Array.isArray(j) ? j : null;
  } catch { return null; }
}

/** One pass over every connected personal number. Returns how many messages were added and how many were tied to a client. */
export async function syncPersonalWhatsApp(admin: Admin, minutes = 15): Promise<{ instances: number; added: number; linked: number }> {
  const { data: rows } = await admin.from('workspace_whatsapp_settings').select('workspace_owner_id,green_api_instance_id,green_api_token').eq('connection_type', 'qr_session').eq('qr_status', 'connected').not('green_api_instance_id', 'is', null).not('green_api_token', 'is', null);
  const { data: extra } = await admin.from('personal_whatsapp_accounts').select('workspace_owner_id,green_api_instance_id,green_api_token').eq('qr_status', 'connected').not('green_api_instance_id', 'is', null).not('green_api_token', 'is', null);
  const accounts = [...(rows ?? []), ...(extra ?? [])] as { workspace_owner_id: string; green_api_instance_id: string; green_api_token: string }[];
  const cache = new Map<string, string | null>();
  let added = 0, linked = 0;
  for (const a of accounts) {
    const instance = String(a.green_api_instance_id).trim(), token = String(a.green_api_token).trim();
    const [incoming, outgoing] = await Promise.all([readLast(instance, token, 'lastIncomingMessages', minutes), readLast(instance, token, 'lastOutgoingMessages', minutes)]);
    const all = [...(incoming ?? []).map(m => ({ m, dir: 'in' as const })), ...(outgoing ?? []).map(m => ({ m, dir: 'out' as const }))].filter(x => x.m.idMessage && x.m.chatId);
    const out = [];
    for (const { m, dir } of all) {
      const lead = await leadForChat(admin, a.workspace_owner_id, m.chatId, cache);
      out.push({
        workspace_owner_id: a.workspace_owner_id, instance_id: instance, direction: dir, external_id: m.idMessage, delivery_status: '',
        event_type: dir === 'in' ? 'incomingMessageReceived' : m.sendByApi ? 'outgoingAPIMessageReceived' : 'outgoingMessageReceived',
        chat_id: m.chatId, sender: m.senderId ?? null,
        body: String(m.textMessage ?? m.extendedTextMessage?.text ?? m.caption ?? '').slice(0, 4000) || null,
        provider_timestamp: m.timestamp ? new Date(m.timestamp * 1000).toISOString() : null,
        payload: { typeMessage: m.typeMessage ?? null, chatName: m.senderName ?? null, sendByApi: m.sendByApi ?? null, synced: true },
        lead_id: lead,
      });
    }
    for (let i = 0; i < out.length; i++) {
      const m = all[i].m;
      if (!waMediaKind(m.typeMessage) || !m.downloadUrl) continue;
      const exists = await admin.from('personal_whatsapp_message_log').select('id').eq('instance_id', instance).eq('external_id', m.idMessage).not('payload->media', 'is', null).limit(1);
      if (exists.data?.length) continue;
      const media = await storeWaMedia(admin, a.workspace_owner_id, String(m.idMessage), m.typeMessage, m.downloadUrl, m.mimeType, m.fileName);
      if (media) (out[i].payload as Record<string, unknown>).media = media;
    }
    if (out.length) {
      const { data: inserted, error } = await admin.from('personal_whatsapp_message_log').upsert(out, { onConflict: 'instance_id,direction,external_id,delivery_status', ignoreDuplicates: true }).select('id');
      if (error) console.error('[wa-sync] upsert', instance, error.message); else added += (inserted ?? []).length;
    }
  }
    // File messages logged without their file (before files were kept, or when the copy failed) get it now; the
    // chat trigger then adds them to the client chat.
    const missing = await admin.from('personal_whatsapp_message_log').select('id,external_id,chat_id,payload').eq('instance_id', instance).in('direction', ['in', 'out']).not('lead_id', 'is', null)
      .in('payload->>typeMessage', ['imageMessage', 'videoMessage', 'audioMessage', 'documentMessage']).is('payload->media', null).gte('created_at', new Date(Date.now() - 3 * 864e5).toISOString()).order('created_at', { ascending: false }).limit(25);
    for (const r of (missing.data ?? []) as { id: string; external_id: string; chat_id: string; payload: Record<string, unknown> | null }[]) {
      const url = await greenDownloadUrl(instance, token, r.chat_id, r.external_id);
      const media = url ? await storeWaMedia(admin, a.workspace_owner_id, r.external_id, r.payload?.['typeMessage'], url) : null;
      await admin.from('personal_whatsapp_message_log').update({ payload: { ...(r.payload ?? {}), media: media ?? { failed: true } } }).eq('id', r.id);
    }
  // Messages already stored without a client (the webhook stores them before anyone links them) get theirs now.
  const since = new Date(Date.now() - 7 * 864e5).toISOString();
  const { data: loose } = await admin.from('personal_whatsapp_message_log').select('workspace_owner_id,chat_id').is('lead_id', null).like('chat_id', '%@c.us').in('direction', ['in', 'out']).gte('created_at', since).order('created_at', { ascending: false }).limit(1000);
  const pairs = new Map<string, { owner: string; chat: string }>();
  for (const r of (loose ?? []) as { workspace_owner_id: string; chat_id: string }[]) pairs.set(`${r.workspace_owner_id}:${r.chat_id}`, { owner: r.workspace_owner_id, chat: r.chat_id });
  for (const { owner, chat } of [...pairs.values()].slice(0, 150)) {
    const lead = await leadForChat(admin, owner, chat, cache);
    if (!lead) continue;
    const { data } = await admin.from('personal_whatsapp_message_log').update({ lead_id: lead }).eq('workspace_owner_id', owner).eq('chat_id', chat).is('lead_id', null).select('id');
    linked += (data ?? []).length;
  }
  return { instances: accounts.length, added, linked };
}
