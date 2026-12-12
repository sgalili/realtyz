export type PersonalWaChatMessage = { id: string; instance: string; chat: string; name: string; body: string; time: string; outgoing: boolean; initiated: boolean; status: string; media?: { kind: 'audio' | 'video' | 'image' | 'document' | 'sticker'; directUrl: string; fileName: string | null } };
export type PersonalWaChatThread = { key: string; instance: string; chat: string; name: string; body: string; time: string; initiated: boolean };
export const personalWaChatKey = (instance: string, chat: string) => `${instance}:${chat}`;
export const personalWaChatTarget = (chat: string) => /^(?:[\d-]+@g\.us|972\d{8,9}@c\.us)$/.test(chat);
/** Provider history enriches only conversations with a confirmed system-origin message. */
export function systemPersonalWaMessages(rows: PersonalWaChatMessage[]) {
  const allowed = new Set(rows.filter(row => row.initiated).map(row => personalWaChatKey(row.instance, row.chat)));
  return rows.filter(row => allowed.has(personalWaChatKey(row.instance, row.chat)));
}
export function mergePersonalWaChatMessages(rows: PersonalWaChatMessage[]) {
  const unique = new Map<string, PersonalWaChatMessage>();
  for (const row of rows) {
    const key = `${personalWaChatKey(row.instance, row.chat)}:${row.id}`;
    const previous = unique.get(key);
    unique.set(key, previous ? { ...previous, ...row, body: row.body || previous.body, name: row.name === row.chat ? previous.name : row.name, initiated: previous.initiated || row.initiated } : row);
  }
  return [...unique.values()].sort((a,b) => a.time.localeCompare(b.time));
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
