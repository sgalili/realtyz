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
  try { await backfillWaMedia(admin, { days: 3, perInstance: 15, budgetMs: 25_000 }); } catch (e) { console.error('[wa-media] backfill', e instanceof Error ? e.message : e); }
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

/** Fills in the files of personal WhatsApp file messages logged without them: asks the provider for a fresh link,
 * copies the file to private storage and updates the log row, and the chat trigger then puts it in the client chat.
 * owner limits it to one broker; the budget keeps it inside one run. Failures are written to integration_error_logs. */
export async function backfillWaMedia(admin: Admin, opts: { owner?: string; days?: number; perInstance?: number; budgetMs?: number } = {}): Promise<{ instances: number; checked: number; stored: number; failed: number }> {
  const started = Date.now(), budget = opts.budgetMs ?? 25_000, days = opts.days ?? 3, per = opts.perInstance ?? 15;
  let q1 = admin.from('workspace_whatsapp_settings').select('workspace_owner_id,green_api_instance_id,green_api_token').eq('connection_type', 'qr_session').eq('qr_status', 'connected').not('green_api_instance_id', 'is', null).not('green_api_token', 'is', null);
  let q2 = admin.from('personal_whatsapp_accounts').select('workspace_owner_id,green_api_instance_id,green_api_token').eq('qr_status', 'connected').not('green_api_instance_id', 'is', null).not('green_api_token', 'is', null);
  if (opts.owner) { q1 = q1.eq('workspace_owner_id', opts.owner); q2 = q2.eq('workspace_owner_id', opts.owner); }
  const [r1, r2] = await Promise.all([q1, q2]);
  const accounts = [...(r1.data ?? []), ...(r2.data ?? [])] as { workspace_owner_id: string; green_api_instance_id: string; green_api_token: string }[];
  let checked = 0, stored = 0, failed = 0;
  const since = new Date(Date.now() - days * 864e5).toISOString();
  for (const acc of accounts) {
    if (Date.now() - started > budget) break;
    const instance = String(acc.green_api_instance_id).trim(), token = String(acc.green_api_token).trim();
    const missing = await admin.from('personal_whatsapp_message_log').select('id,external_id,chat_id,payload').eq('instance_id', instance).in('direction', ['in', 'out'])
      .in('payload->>typeMessage', ['imageMessage', 'videoMessage', 'audioMessage', 'documentMessage']).is('payload->media', null).like('chat_id', '%@c.us').gte('created_at', since)
      .order('created_at', { ascending: false }).limit(per);
    if (missing.error) {
      await admin.from('integration_error_logs').insert({ integration: 'whatsapp', function_name: 'backfillWaMedia', error_message: missing.error.message.slice(0, 500), context: { instance } });
      continue;
    }
    for (const r of (missing.data ?? []) as { id: string; external_id: string; chat_id: string; payload: Record<string, unknown> | null }[]) {
      if (Date.now() - started > budget) break;
      checked++;
      const url = await greenDownloadUrl(instance, token, r.chat_id, r.external_id);
      const media = url ? await storeWaMedia(admin, acc.workspace_owner_id, r.external_id, r.payload?.['typeMessage'], url) : null;
      if (media) stored++; else failed++;
      await admin.from('personal_whatsapp_message_log').update({ payload: { ...(r.payload ?? {}), media: media ?? { failed: true, at: new Date().toISOString() } } }).eq('id', r.id);
    }
  }
  return { instances: accounts.length, checked, stored, failed };
}
