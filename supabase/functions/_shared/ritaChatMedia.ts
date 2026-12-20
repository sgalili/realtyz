// Rita chats shown like WhatsApp: delivery ticks and real attachments (stored privately in rita-chat-media).

export type RitaMediaKind = 'image' | 'video' | 'audio' | 'document';
export type RitaMedia = { kind: RitaMediaKind; path: string; mime: string; name: string };
export type OfficialWa = { phone_number_id: string; access_token: string; api_version: string };

export const RITA_MEDIA_BUCKET = 'rita-chat-media';

/** WhatsApp message type for a file, by its mime type. */
export function ritaMediaKind(mime: string): RitaMediaKind {
  if (/^image\/(jpeg|png|webp)$/i.test(mime)) return 'image';
  if (/^video\/(mp4|3gpp)$/i.test(mime)) return 'video';
  if (/^audio\//i.test(mime)) return 'audio';
  return 'document';
}

const RANK: Record<string, number> = { sent: 1, delivered: 2, read: 3 };
/** A late or repeated webhook never moves the ticks backwards; a failure only replaces an unconfirmed send. */
export function nextDeliveryStatus(current: string | null | undefined, incoming: string): string | null {
  if (incoming === 'failed') return (RANK[current ?? ''] ?? 0) >= 2 ? null : 'failed';
  const to = RANK[incoming];
  if (!to) return null;
  return to > (RANK[current ?? ''] ?? 0) ? incoming : null;
}

/** The active official (Meta) number's credentials. */
// deno-lint-ignore no-explicit-any
export async function officialWa(admin: any): Promise<OfficialWa | null> {
  const { data: rows } = await admin.from('wa_providers').select('config').eq('provider_name', 'WBA').eq('is_official', true).eq('is_active', true).order('updated_at', { ascending: false });
  for (const row of rows ?? []) {
    const c = (row.config ?? {}) as Record<string, unknown>;
    const phone_number_id = String(c.phone_number_id || Deno.env.get('META_WA_PHONE_NUMBER_ID') || '');
    const access_token = String(c.access_token || Deno.env.get('META_WA_ACCESS_TOKEN') || '');
    if (phone_number_id && access_token) return { phone_number_id, access_token, api_version: String(c.api_version || 'v26.0') };
  }
  return null;
}

/** Blue ticks for the sender: Rita has read the incoming message. With typing, the sender also sees "מקליד…"
 * until Rita's reply goes out (WhatsApp hides it by itself after 25 seconds). */
export async function markWhatsAppRead(cfg: OfficialWa, messageId: string, typing = false) {
  const res = await fetch(`https://graph.facebook.com/${cfg.api_version}/${cfg.phone_number_id}/messages`, {
    method: 'POST', headers: { Authorization: `Bearer ${cfg.access_token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ messaging_product: 'whatsapp', status: 'read', message_id: messageId, ...(typing ? { typing_indicator: { type: 'text' } } : {}) }),
    signal: AbortSignal.timeout(10000),
  }).catch(() => null);
  if (res && !res.ok) console.warn('[rita-read] mark read rejected', res.status);
}

/** Downloads a received WhatsApp attachment (Meta hosts only, at most 25MB). */
export async function fetchWaMedia(cfg: OfficialWa, mediaId: string, fallbackMime = ''): Promise<{ bytes: Uint8Array; mime: string } | null> {
  const info = await fetch(`https://graph.facebook.com/${cfg.api_version}/${mediaId}`, { headers: { Authorization: `Bearer ${cfg.access_token}` }, signal: AbortSignal.timeout(15000) }).then(r => r.ok ? r.json() : null).catch(() => null);
  if (!info?.url || !/^https:\/\/[^/]*(fbsbx\.com|facebook\.com|whatsapp\.net)\//.test(String(info.url))) return null;
  if (Number(info.file_size ?? 0) > 25 * 1024 * 1024) return null;
  const file = await fetch(String(info.url), { headers: { Authorization: `Bearer ${cfg.access_token}` }, signal: AbortSignal.timeout(30000) }).catch(() => null);
  if (!file?.ok) return null;
  const mime = String(info.mime_type || fallbackMime || 'application/octet-stream').split(';')[0]!;
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (bytes.byteLength > 25 * 1024 * 1024) return null;
  return { bytes, mime };
}

/** Keeps a received attachment in the private bucket so it can be shown in Rita's chats. */
// deno-lint-ignore no-explicit-any
export async function storeMediaBytes(admin: any, media: { bytes: Uint8Array; mime: string }, messageId: string, fileName: string): Promise<RitaMedia | null> {
  const path = `inbound/${messageId.replace(/[^A-Za-z0-9_-]/g, '')}`;
  const { error } = await admin.storage.from(RITA_MEDIA_BUCKET).upload(path, media.bytes, { contentType: media.mime, upsert: true });
  if (error) { console.warn('[rita-media] store failed', error.message); return null; }
  return { kind: ritaMediaKind(media.mime), path, mime: media.mime, name: fileName || 'קובץ' };
}

/** Downloads a received WhatsApp attachment into the private bucket. */
// deno-lint-ignore no-explicit-any
export async function storeInboundMedia(admin: any, cfg: OfficialWa, mediaId: string, messageId: string, fallbackMime: string, fileName: string): Promise<RitaMedia | null> {
  const media = await fetchWaMedia(cfg, mediaId, fallbackMime);
  return media ? storeMediaBytes(admin, media, messageId, fileName) : null;
}
