// Copies a personal WhatsApp file (photo, video, voice note, document) into the private personal-wa-media bucket,
// so the client chat can show it long after the provider's link expires. Returns the descriptor stored in the log payload.
type Admin = any;
export type StoredWaMedia = { path: string; mime: string; kind: 'image' | 'video' | 'audio' | 'document' | 'sticker'; name: string | null };

const KINDS: Record<string, StoredWaMedia['kind']> = { imageMessage: 'image', videoMessage: 'video', audioMessage: 'audio', documentMessage: 'document', stickerMessage: 'sticker' };
const EXT: Record<string, string> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/gif': 'gif', 'video/mp4': 'mp4', 'audio/ogg': 'ogg', 'audio/mpeg': 'mp3', 'application/pdf': 'pdf' };
const MAX_BYTES = 60 * 1024 * 1024;

export function waMediaKind(typeMessage: unknown): StoredWaMedia['kind'] | null {
  return typeof typeMessage === 'string' ? KINDS[typeMessage] ?? null : null;
}

export async function storeWaMedia(admin: Admin, owner: string, externalId: string, typeMessage: unknown, downloadUrl: unknown, mimeHint?: unknown, fileName?: unknown): Promise<StoredWaMedia | null> {
  const kind = waMediaKind(typeMessage);
  if (!kind || typeof downloadUrl !== 'string' || !/^https:\/\//i.test(downloadUrl) || !owner || !externalId) return null;
  try {
    const res = await fetch(downloadUrl, { signal: AbortSignal.timeout(30000) });
    if (!res.ok) return null;
    const declared = Number(res.headers.get('content-length') ?? 0);
    if (declared > MAX_BYTES) return null;
    const blob = await res.blob();
    if (!blob.size || blob.size > MAX_BYTES) return null;
    const mime = String(mimeHint || res.headers.get('content-type') || blob.type || 'application/octet-stream').split(';')[0].trim().toLowerCase();
    const ext = EXT[mime] ?? ((mime.split('/')[1] ?? 'bin').replace(/[^a-z0-9]/g, '').slice(0, 5) || 'bin');
    const path = `${owner}/incoming/${externalId.replace(/[^A-Za-z0-9_-]/g, '')}.${ext}`;
    const up = await admin.storage.from('personal-wa-media').upload(path, blob, { contentType: mime, upsert: true });
    if (up.error) { console.error('[wa-media] upload', up.error.message); return null; }
    return { path, mime, kind, name: typeof fileName === 'string' && fileName ? fileName.slice(0, 200) : null };
  } catch (e) {
    console.error('[wa-media] fetch', e instanceof Error ? e.message : String(e));
    return null;
  }
}

/** Asks the provider for a fresh link to an older file message (the original link is not kept). */
export async function greenDownloadUrl(instance: string, token: string, chatId: string, idMessage: string): Promise<string | null> {
  try {
    const r = await fetch(`https://api.green-api.com/waInstance${instance}/downloadFile/${token}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ chatId, idMessage }), signal: AbortSignal.timeout(20000) });
    if (!r.ok) return null;
    const j = await r.json().catch(() => null);
    return typeof j?.downloadUrl === 'string' ? j.downloadUrl : null;
  } catch { return null; }
}
