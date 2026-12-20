// Files sent to Rita (official WhatsApp, in-app chat): an instant acknowledgement by type, then the
// content read for her (vision for images, text for documents, transcript for voice). Nothing is made public.

import { NOUN, type InboundMediaKind } from './ritaMediaAck.ts';
export { mediaAckText, mediaFailText, mediaKindOf, type InboundMediaKind } from './ritaMediaAck.ts';

const GATEWAY = 'https://ai.gateway.lovable.dev/v1';
const VISION_MODEL = 'google/gemini-2.5-flash';
const STT_MODEL = 'openai/gpt-4o-transcribe';
const MAX_VISION_BYTES = 12 * 1024 * 1024;
const MAX_AUDIO_BYTES = 24 * 1024 * 1024;

/** The WhatsApp node that carries a file, if the message has one. */
// deno-lint-ignore no-explicit-any
export function inboundMediaNode(m: any): { kind: InboundMediaKind; id: string; mime: string; name: string; caption: string } | null {
  for (const kind of ['image', 'document', 'audio', 'video', 'sticker'] as const) {
    const n = m?.[kind] ?? (kind === 'audio' ? m?.voice : null);
    if (n?.id) return { kind, id: String(n.id), mime: String(n.mime_type ?? ''), name: String(n.filename ?? ''), caption: String(n.caption ?? '').trim() };
  }
  return null;
}

function toBase64(bytes: Uint8Array): string {
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}

const VISION_PROMPT = `את ריטה, עוזרת דיגיטלית של TORAFF למתווכים. המשתמש שלח לך קובץ. כתבי בעברית, בלי markdown:
1. מה זה בשורה אחת (צילום מסך של איזו אפליקציה או מסך, תמונת נכס, מסמך, חוזה וכו׳).
2. כל הטקסט שמופיע בקובץ, מילה במילה ככל האפשר (בצילום מסך: כותרות, כפתורים, הודעות שגיאה, מספרים). במסמך ארוך: עד 60 שורות של העיקר.
3. פרטים חשובים נוספים שרואים (למשל הודעת שגיאה, שדה ריק, סטטוס).
אל תמציאי מה שלא רואים. אם לא קריא, כתבי שלא קריא.`;

async function readWithVision(bytes: Uint8Array, mime: string, key: string): Promise<string | null> {
  if (bytes.byteLength > MAX_VISION_BYTES) return null;
  const res = await fetch(`${GATEWAY}/chat/completions`, {
    method: 'POST', headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ model: VISION_MODEL, max_tokens: 1500, messages: [{ role: 'user', content: [
      { type: 'text', text: VISION_PROMPT },
      { type: 'image_url', image_url: { url: `data:${mime};base64,${toBase64(bytes)}` } },
    ] }] }),
    signal: AbortSignal.timeout(25000),
  });
  if (!res.ok) { console.warn('[rita-media] vision failed', res.status); return null; }
  const j = await res.json().catch(() => null);
  const text = String(j?.choices?.[0]?.message?.content ?? '').trim();
  return text || null;
}

/** Speech to text through the same gateway STT used for WhatsApp voice notes. */
export async function transcribeAudioBytes(bytes: Uint8Array, mime: string, key: string, language = 'he'): Promise<string | null> {
  if (bytes.byteLength < 512 || bytes.byteLength > MAX_AUDIO_BYTES) return null;
  const type = String(mime || 'audio/ogg').split(';')[0]!;
  const ext = ({ 'audio/mpeg': 'mp3', 'audio/mp3': 'mp3', 'audio/mp4': 'm4a', 'audio/m4a': 'm4a', 'audio/x-m4a': 'm4a', 'audio/amr': 'amr', 'audio/wav': 'wav', 'audio/webm': 'webm' } as Record<string, string>)[type] ?? 'ogg';
  const form = new FormData();
  form.append('model', STT_MODEL);
  form.append('file', new Blob([new Uint8Array(bytes).buffer], { type }), `voice.${ext}`);
  form.append('language', language);
  const res = await fetch(`${GATEWAY}/audio/transcriptions`, { method: 'POST', headers: { Authorization: `Bearer ${key}` }, body: form, signal: AbortSignal.timeout(30000) });
  if (!res.ok) { console.warn('[rita-media] stt failed', res.status); return null; }
  const j = await res.json().catch(() => null);
  return String(j?.text ?? '').trim() || null;
}

const TEXT_MIME = /^(text\/|application\/(json|csv|xml))/i;

/** What Rita can read from the file, or null when it cannot be read. Video is not watched. */
export async function readMediaContent(input: { kind: InboundMediaKind; bytes: Uint8Array; mime: string }): Promise<string | null> {
  const key = Deno.env.get('LOVABLE_API_KEY');
  const mime = String(input.mime || '').split(';')[0]!.toLowerCase();
  try {
    if (input.kind === 'audio') return key ? await transcribeAudioBytes(input.bytes, mime, key) : null;
    if (input.kind === 'video' || input.kind === 'sticker') return null;
    if (input.kind === 'document' && TEXT_MIME.test(mime)) return new TextDecoder().decode(input.bytes.subarray(0, 200_000)).slice(0, 8000).trim() || null;
    if (!key) return null;
    if (input.kind === 'image' && /^image\/(jpeg|png|webp|gif|heic|heif)$/.test(mime)) return await readWithVision(input.bytes, mime, key);
    if (input.kind === 'document' && mime === 'application/pdf') return await readWithVision(input.bytes, mime, key);
    return null;
  } catch (e) {
    console.warn('[rita-media] read failed', input.kind, e instanceof Error ? e.message : String(e));
    return null;
  }
}

/**
 * The file as a message Rita's normal conversation can answer (it never starts with "[", which marks an empty
 * placeholder). A voice note becomes its transcript, like a typed message.
 */
export function mediaMessageText(input: { kind: InboundMediaKind; name?: string; caption?: string; content: string | null }): string {
  const caption = String(input.caption ?? '').trim();
  const content = String(input.content ?? '').trim().slice(0, 2400);
  if (input.kind === 'audio' && content) return content;
  const head = { image: '📷 שלחתי תמונה', document: `📄 שלחתי קובץ${input.name ? ` (${input.name.slice(0, 80)})` : ''}`, audio: '🎤 שלחתי הודעה קולית', video: '🎬 שלחתי סרטון', sticker: '🙂 שלחתי מדבקה' }[input.kind];
  const lines = [head];
  if (caption) lines.push(`הכיתוב ששלחתי: ${caption}`);
  if (content) lines.push(`מה שריטה קראה בקובץ: ${content}`);
  else if (input.kind === 'video') lines.push('(ריטה לא צופה בסרטונים: עני לפי הכיתוב אם יש, ובקשי בקצרה צילום מסך או תיאור במילים.)');
  else if (input.kind !== 'sticker') lines.push(`(לא ניתן היה לפתוח את ${NOUN[input.kind]}: אמרי זאת בכנות במשפט אחד ובקשי לשלוח שוב או לכתוב במילים.)`);
  return lines.join('\n');
}
