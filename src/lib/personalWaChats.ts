export type PersonalWaChatMessage = { id: string; instance: string; chat: string; name: string; body: string; time: string; outgoing: boolean; initiated: boolean; status: string; error?: string; statusOnly?: boolean; media?: { kind: 'audio' | 'video' | 'image' | 'document' | 'sticker'; directUrl: string; fileName: string | null } };
export type PersonalWaChatThread = { key: string; instance: string; chat: string; name: string; body: string; time: string; initiated: boolean };
export const personalWaChatKey = (instance: string, chat: string) => `${instance}:${chat}`;
export const personalWaChatTarget = (chat: string) => /^(?:[\d-]+@g\.us|972\d{8,9}@c\.us)$/.test(chat);
/** Provider history enriches only conversations with a confirmed system-origin message. */
export function systemPersonalWaMessages(rows: PersonalWaChatMessage[]) {
  const allowed = new Set(rows.filter(row => row.initiated).map(row => personalWaChatKey(row.instance, row.chat)));
  return rows.filter(row => allowed.has(personalWaChatKey(row.instance, row.chat)));
}
/** WhatsApp ticks: higher is newer. Unknown values rank as just sent. */
const STATUS_RANK: Record<string, number> = { failed: -1, noaccount: -1, pending: 0, accepted: 0, sent: 1, delivered: 2, read: 3, played: 3 };
export const personalWaStatusRank = (status: string) => STATUS_RANK[status?.toLowerCase?.() ?? ''] ?? 0;
// A refusal from WhatsApp replaces "waiting"; only a real delivery receipt can come after it.
const newerStatus = (a: string, b: string) => {
  const ra = personalWaStatusRank(a), rb = personalWaStatusRank(b);
  if (rb < 0 && ra <= 0 && b) return b;
  if (ra < 0 && rb <= 0) return a;
  return rb > ra ? b : a || b;
};
/** Why a message was not sent, in plain Hebrew. */
export function personalWaFailureText(error: string | undefined, chat: string) {
  if (!error) return null;
  if (/forbidden|group_admin_only/i.test(error) && /@g\.us$/.test(chat)) return 'לא נשלחה: רק מנהלי הקבוצה יכולים לשלוח בה הודעות';
  if (/forbidden/i.test(error)) return 'לא נשלחה: וואטסאפ חסם את השליחה לשיחה הזו';
  return 'לא נשלחה';
}
export function mergePersonalWaChatMessages(rows: PersonalWaChatMessage[]) {
  const unique = new Map<string, PersonalWaChatMessage>();
  for (const row of rows) {
    const key = `${personalWaChatKey(row.instance, row.chat)}:${row.id}`;
    const previous = unique.get(key);
    if (!previous) { unique.set(key, row); continue; }
    // A delivery receipt only moves the ticks forward; it never changes who sent the message, its text or its time.
    if (row.statusOnly) { unique.set(key, { ...previous, status: newerStatus(previous.status, row.status), error: row.error ?? previous.error }); continue; }
    const base = previous.statusOnly ? row : { ...previous, ...row, body: row.body || previous.body, name: row.name === row.chat ? previous.name : row.name, initiated: previous.initiated || row.initiated, outgoing: previous.outgoing || row.outgoing };
    unique.set(key, { ...base, statusOnly: false, status: newerStatus(previous.status, row.status), error: row.error ?? previous.error });
  }
  return [...unique.values()].filter(row => !row.statusOnly).sort((a,b) => a.time.localeCompare(b.time));
}
export function personalWaHistoryMedia(row: Record<string, unknown>): PersonalWaChatMessage['media'] | null {
  const url = row['downloadUrlFile'];
  if (typeof url !== 'string' || !/^https:\/\//i.test(url)) return null;
  const types = { audioMessage: 'audio', videoMessage: 'video', imageMessage: 'image', documentMessage: 'document', stickerMessage: 'sticker' } as const;
  const type = row['typeMessage'];
  if (typeof type !== 'string' || !(type in types)) return null;
  return { kind: types[type as keyof typeof types], directUrl: url, fileName: typeof row['fileName'] === 'string' ? row['fileName'] : null };
}
export function personalWaChatThreads(rows: PersonalWaChatMessage[]) {
  const threads = new Map<string, PersonalWaChatThread>();
  for (const row of mergePersonalWaChatMessages(rows)) {
    const key = personalWaChatKey(row.instance,row.chat); const previous = threads.get(key);
    threads.set(key,{key,instance:row.instance,chat:row.chat,name:row.name === row.chat && previous ? previous.name : row.name,body:row.body,time:row.time,initiated:!!previous?.initiated || row.initiated});
  }
  return [...threads.values()].sort((a,b)=>b.time.localeCompare(a.time));
}
