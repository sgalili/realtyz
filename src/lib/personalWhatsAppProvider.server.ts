import { personalWaAvatar } from './personalWaAvatar';
import { personalWaRecipientName, personalWaRecipientPhoto } from './personalWaRecipients';

export function personalGreenLinkedPhone(settings: Record<string, unknown>): string {
  return String(settings['phone'] || settings['wid'] || '').split(/[:@]/)[0]?.replace(/\D/g, '') ?? '';
}
export type PersonalGreenConnection = { instance: string; token: string; phone: string };
export class PersonalGreenError extends Error {
  constructor(public readonly reason: string) { super(PERSONAL_GREEN_REASONS[reason] ?? (reason === 'provider_permission_or_restriction' ? 'הפעולה נדחתה בשל הרשאה או הגבלה בחיבור. נדרשת בדיקה לפני חידוש.' : reason === 'provider_rate_limit' ? 'וואטסאפ ביקש להאט. ההודעה ממתינה בתור לניסיון מבוקר נוסף.' : reason === 'provider_backlog_stop' ? 'יש הודעות ממתינות בוואטסאפ. התור נעצר כדי למנוע כפילות.' : 'לא התקבל אישור שליחה. נדרשת בדיקה לפני ניסיון נוסף.')); }
}
const PERSONAL_GREEN_REASONS: Record<string, string> = {
  provider_read_unavailable: 'בדיקת החיבור לוואטסאפ לא הושלמה. לא בוצעה בקשת שליחה. יש לבדוק את החיבור לפני ניסיון נוסף.',
  uncertain_delivery_review: 'וואטסאפ לא החזיר אישור שליחה וההודעה גם לא נמצאה בהודעות היוצאות לאחר שלוש בדיקות. ייתכן שלא נשלחה. היא סומנה לבדיקה ולא תישלח שוב אוטומטית כדי למנוע כפילות.',
  group_no_longer_available: 'הקבוצה כבר לא נמצאת בחיבור האישי. ייתכן שיצאת ממנה או שהיא נמחקה.',
  whatsapp_not_authorized_or_warning: 'החיבור האישי מנותק או שוואטסאפ הציג אזהרה. חברו מחדש בחלונית חיבורים.',
  linked_phone_changed: 'המספר המקושר בוואטסאפ השתנה. חברו מחדש את המספר האישי.',
  connection_unavailable: 'החיבור האישי אינו זמין בחשבון הזה.',
  group_list_unavailable: 'לא ניתן לקרוא כרגע את רשימת הקבוצות מוואטסאפ. נסו שוב בעוד רגע.',
};
export async function personalGreenRequest(connection: PersonalGreenConnection, method: string, body?: Record<string, unknown>, request: typeof fetch = fetch, timeoutMs = 15000): Promise<unknown> {
  if (!/^\d+$/.test(connection.instance) || !connection.token) throw new PersonalGreenError('connection_unavailable');
  // Only private, short-lived connection reads are reused; sends and unknown outcomes are never cached.
  const cacheable = request === fetch && !body && (method === 'getWaSettings' || method === 'getStateInstance');
  const cache = cacheable ? (await import('@/integrations/supabase/client.server')).supabaseAdmin : null;
  if (cache) {
    const { data, error } = await cache.from('personal_wa_connection_read_cache').select('response').eq('instance_id', connection.instance).eq('method', method).gt('expires_at', new Date().toISOString()).maybeSingle();
    if (error) throw new PersonalGreenError('connection_unavailable');
    if (data) return data.response;
  }
  try {
    const response = await request(`https://${connection.instance.slice(0, 4)}.api.greenapi.com/waInstance${connection.instance}/${method}/${encodeURIComponent(connection.token)}`, {
      method: body ? 'POST' : 'GET', headers: { 'Content-Type': 'application/json' },
      ...(body ? { body: JSON.stringify(body) } : {}), signal: AbortSignal.timeout(timeoutMs),
    });
    const data: unknown = await response.json().catch(() => null);
    const provider = record(data);
    const code = typeof provider['code'] === 'number' ? provider['code'] : response.status;
    if (!response.ok || code >= 400) {
      console.warn('[personal-wa-read] provider failure', { method, status: response.status, code, message: String(provider['message'] ?? provider['description'] ?? '').slice(0, 200) });
      throw new PersonalGreenError(code === 429 ? 'provider_rate_limit' : code === 403 ? 'provider_permission_or_restriction' : body && /^send/.test(method) && code >= 500 ? 'uncertain_provider_response' : `provider_http_${code}`);
    }
    if (cache && data && typeof data === 'object' && !Array.isArray(data)) {
      const { error } = await cache.from('personal_wa_connection_read_cache').upsert({ instance_id: connection.instance, method, response: data as NonNullable<import('@/integrations/supabase/types').Json>, expires_at: new Date(Date.now() + (method === 'getWaSettings' ? 65000 : 2000)).toISOString() });
      if (error) throw new PersonalGreenError('connection_unavailable');
    }
    return data;
  } catch (error) {
    if (error instanceof PersonalGreenError) throw error;
    throw new PersonalGreenError(body && /^send/.test(method) ? 'uncertain_provider_response' : 'provider_read_unavailable');
  }
}
function record(value: unknown): Record<string, unknown> { return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {}; }
export async function checkPersonalGreen(connection: PersonalGreenConnection, request: typeof fetch = fetch) {
  const state = record(await personalGreenRequest(connection, 'getStateInstance', undefined, request));
  if (state['stateInstance'] !== 'authorized') throw new PersonalGreenError('whatsapp_not_authorized_or_warning');
  const settings = record(await personalGreenRequest(connection, 'getWaSettings', undefined, request));
  const livePhone = personalGreenLinkedPhone(settings);
  if (!livePhone || livePhone !== connection.phone.replace(/\D/g, '')) throw new PersonalGreenError('linked_phone_changed');
  const queue = await personalGreenRequest(connection, 'showMessagesQueue', undefined, request);
  if (!Array.isArray(queue) || queue.length) throw new PersonalGreenError('provider_backlog_stop');
}
/** Lighter check for read-only recipient lists: authorized and same linked phone, no send-queue gate. */
export async function checkPersonalGreenReadable(connection: PersonalGreenConnection, request: typeof fetch = fetch) {
  const state = record(await personalGreenRequest(connection, 'getStateInstance', undefined, request));
  if (state['stateInstance'] !== 'authorized') throw new PersonalGreenError('whatsapp_not_authorized_or_warning');
}
// getChats answers in about a second even on large accounts, while getContacts can take over 30 seconds,
// so groups come from the chat list (names and archive state included) and contacts fall back to it.
export async function personalGreenGroups(connection: PersonalGreenConnection, request: typeof fetch = fetch) {
  let rows = await personalGreenRequest(connection, 'getChats', undefined, request, 20000).catch(() => null);
  if (!Array.isArray(rows) || !rows.some(row => /@g\.us$/.test(String(record(row)['id'] ?? '')))) rows = await personalGreenRequest(connection, 'getContacts', undefined, request, 25000);
  if (!Array.isArray(rows)) throw new PersonalGreenError('group_list_unavailable');
  return rows.map(record).filter(row => /^[\d-]+@g\.us$/.test(String(row['id'] ?? '')))
    .map(row => ({ id: String(row['id']), name: personalWaRecipientName(row) || String(row['id']), photo: personalWaRecipientPhoto(row), archived: row['archive'] === true || row['archived'] === true || row['isArchived'] === true }));
}
/** Photo and member count for a few groups; each failure simply leaves the field empty. */
export async function personalGreenGroupDetails(connection: PersonalGreenConnection, ids: string[], request: typeof fetch = fetch) {
  const out: { id: string; photo: string | null; members: number | null; invite: string | null }[] = [];
  const queue = [...ids];
  const worker = async () => { for (let id = queue.shift(); id; id = queue.shift()) {
    const [data, avatar] = await Promise.all([
      personalGreenRequest(connection, 'getGroupData', { groupId: id }, request, 4000).catch(() => null),
      personalGreenRequest(connection, 'getAvatar', { chatId: id }, request, 4000).catch(() => null),
    ]);
    const participants = record(data)['participants'];
    const url = record(avatar)['urlAvatar'];
    // WhatsApp gives the invite link only when this line is a group admin; it opens the group in the app.
    const link = record(data)['groupInviteLink'];
    out.push({ id, photo: personalWaAvatar(url) ?? personalWaAvatar(record(data)['avatar']), members: Array.isArray(participants) ? participants.length : null, invite: typeof link === 'string' && /^https:\/\/chat\.whatsapp\.com\/[A-Za-z0-9]+$/.test(link) ? link : null });
  } };
  await Promise.all([worker(), worker()]);
  return out;
}
export async function personalGreenContacts(connection: PersonalGreenConnection, request: typeof fetch = fetch, fullAddressBook = false) {
  let contacts = await personalGreenRequest(connection, 'getContacts', undefined, request, 20000).catch(() => null);
  if (!fullAddressBook && (!Array.isArray(contacts) || !contacts.some(row => /^972\d{8,9}@c\.us$/.test(String(record(row)['id'] ?? ''))))) contacts = await personalGreenRequest(connection, 'getChats', undefined, request, 20000);
  if (!Array.isArray(contacts)) throw new PersonalGreenError('contact_list_unavailable');
  // Read the actual address book, retaining large saved lists rather than only recent chats.
  const sorted: unknown[] = [...contacts].sort((a, b) => Number(!!(record(b)['name'] || record(b)['contactName'])) - Number(!!(record(a)['name'] || record(a)['contactName'])));
  return sorted.map(record).filter(contact => /^972\d{8,9}@c\.us$/.test(String(contact['id'] ?? '')))
    .map(contact => ({ id: String(contact['id']), name: personalWaRecipientName(contact) || String(contact['id']), ...(personalWaRecipientPhoto(contact) ? { photo: personalWaRecipientPhoto(contact) } : {}) }));
}
/** WhatsApp-owned display names and photos for the visible contacts only. */
export async function personalGreenContactDetails(connection: PersonalGreenConnection, ids: string[], request: typeof fetch = fetch) {
  const out: { id: string; name: string | null; photo: string | null }[] = [];
  const queue = [...ids];
  const worker = async () => { for (let id = queue.shift(); id; id = queue.shift()) {
    const [data, avatar] = await Promise.all([
      personalGreenRequest(connection, 'getContactInfo', { chatId: id }, request, 4000).catch(() => null),
      personalGreenRequest(connection, 'getAvatar', { chatId: id }, request, 4000).catch(() => null),
    ]);
    const info = record(data);
    const image = record(avatar);
    const name = personalWaRecipientName(info);
    const candidate = String(image['urlAvatar'] || info['avatar'] || info['urlAvatar'] || '').trim();
    out.push({ id, name: name || null, photo: personalWaAvatar(candidate) });
  } };
  await Promise.all([worker(), worker()]);
  return out;
}
/** Read the provider's available direct-chat journal. History depth is limited by what the personal connection retained. */
export async function personalGreenChatHistory(connection: PersonalGreenConnection, chatId: string, count = 1000, request: typeof fetch = fetch) {
  if (!/^(?:972\d{8,9}@c\.us|[\d-]+@g\.us)$/.test(chatId)) throw new PersonalGreenError('invalid_chat');
  const boundedCount = Math.max(1, Math.min(1000, Math.trunc(count)));
  return personalGreenRequest(connection, 'getChatHistory', { chatId, count: boundedCount }, request);
}

/**
 * Before an automatic reply from the personal number: the incoming chat is marked read (blue ticks) and the
 * other side sees the standard "מקליד…" for a few seconds, about as long as a person would type the text.
 * Never throws: a reply is never held back by the typing notice.
 */
export async function personalTypingBeforeReply(connection: PersonalGreenConnection, chatId: string, text: string, opts: { markRead?: boolean } = {}, request: typeof fetch = fetch) {
  const typingMs = Math.min(7000, Math.max(2500, text.length * 35));
  if (opts.markRead !== false) await personalGreenRequest(connection, 'readChat', { chatId }, request, 8000).catch(() => null);
  await personalGreenRequest(connection, 'sendTyping', { chatId, typingTime: typingMs }, request, 8000).catch(() => null);
  await new Promise(resolve => setTimeout(resolve, typingMs));
}

export async function sendPersonalGreenCampaign(connection: PersonalGreenConnection, kind: 'group' | 'status' | 'contact', target: string, message: string, request: typeof fetch = fetch, media?: { urlFile: string; fileName: string }, participants: string[] = []) {
  await checkPersonalGreen(connection, request);
  if (kind === 'group') {
    const groups = await personalGreenGroups(connection, request);
    if (!groups.some(group => group.id === target)) throw new PersonalGreenError('group_no_longer_available');
  }
  const method = media ? kind === 'status' ? 'sendMediaStatus' : 'sendFileByUrl' : kind === 'status' ? 'sendTextStatus' : 'sendMessage';
  const body = media ? kind === 'status' ? { ...media, caption: message, participants } : { ...media, chatId: target, caption: message } : kind === 'status' ? { message, participants } : { chatId: target, message, linkPreview: false };
  const startedAt = Math.floor(Date.now() / 1000);
  let result: Record<string, unknown> = {};
  try { result = record(await personalGreenRequest(connection, method, body, request, 25000)); }
  catch (error) {
    // Transport failures can follow acceptance: verify, never resend.
    if (!(error instanceof PersonalGreenError) || error.reason !== 'uncertain_provider_response') throw error;
  }
  if (typeof result['idMessage'] === 'string' && result['idMessage']) return result['idMessage'];
  // No message ID: never resend (that could duplicate). Look the message up in the recent outgoing list a few times instead.
  const verified = media ? null : await findRecentPersonalOutgoing(connection, kind === 'status' ? 'status@broadcast' : target, message, request, 3, 2500, startedAt);
  if (verified) return verified;
  console.error('[personal-wa-campaign] uncertain_delivery', { instance: connection.instance, target, method });
  throw new PersonalGreenError('uncertain_delivery_review');
}

export async function findRecentPersonalOutgoing(connection: PersonalGreenConnection, chatId: string, message: string, request: typeof fetch = fetch, attempts = 3, delayMs = 2500, startedAt?: number): Promise<string | null> {
  for (let attempt = 0; attempt < attempts; attempt++) {
    if (attempt > 0 && delayMs > 0) await new Promise(resolve => setTimeout(resolve, delayMs));
    try {
      const response = await request(`https://${connection.instance.slice(0, 4)}.api.greenapi.com/waInstance${connection.instance}/lastOutgoingMessages/${encodeURIComponent(connection.token)}?minutes=10`, { signal: AbortSignal.timeout(10000) });
      if (!response.ok) continue;
      const rows: unknown = await response.json();
      if (!Array.isArray(rows)) continue;
      const text = message.trim();
      const matches = rows.map(record).filter(row => String(row['chatId'] ?? '') === chatId && !!text && String(row['textMessage'] ?? row['caption'] ?? '').trim() === text && (startedAt === undefined || (Number(row['timestamp']) >= startedAt && Number(row['timestamp']) <= Math.floor(Date.now() / 1000) + 5)));
      const hit = matches.length === 1 ? matches[0] : undefined;
      if (hit && typeof hit['idMessage'] === 'string' && hit['idMessage']) return hit['idMessage'];
    } catch { /* keep checking up to the limit */ }
  }
  return null;
}