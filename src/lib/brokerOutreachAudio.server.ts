import { IVR_DEFAULT_VOICES, IVR_MODEL_ID, IVR_VOICE_SETTINGS } from '../../supabase/functions/_shared/ivrVoices';

const MAX_AUDIO_BYTES = 5 * 1024 * 1024;
type Alignment = { characters?: string[]; character_end_times_seconds?: number[] };

/** Require alignment through the last sentence; never upload a partial provider result. */
export function decodeCompleteBrokerAudio(value: { audio_base64?: string; alignment?: Alignment | null }, text: string): Uint8Array {
  const alignment = value.alignment;
  const canonical = (s: string) => s.replace(/\s|[.,!?״"׳']/gu, '').normalize('NFKC');
  if (!alignment?.characters || canonical(alignment.characters.join('')) !== canonical(text)) throw new Error('voice_incomplete: חסרה השלמת המשפט האחרון בהקלטה');
  const end = alignment.character_end_times_seconds?.at(-1);
  if (typeof end !== 'number' || !Number.isFinite(end) || end <= 0) throw new Error('voice_incomplete: חסר זמן סיום להקלטה');
  const encoded = value.audio_base64;
  if (!encoded || encoded.length > Math.ceil(MAX_AUDIO_BYTES / 3) * 4) throw new Error('voice_incomplete: ההקלטה חסרה או גדולה מדי');
  const binary = atob(encoded);
  if (binary.length < 1024 || binary.length > MAX_AUDIO_BYTES) throw new Error('voice_incomplete: קובץ ההקלטה אינו תקין');
  // The requested output is 128-kbit/s CBR MP3. Its bytes must cover the final spoken timestamp.
  if (binary.length < Math.floor(Math.max(0, end - 0.1) * 16_000)) throw new Error('voice_incomplete: קובץ ההקלטה נחתך לפני סוף המשפט');
  return Uint8Array.from(binary, character => character.charCodeAt(0));
}

export async function generateCompleteBrokerAudio(text: string, key: string): Promise<Uint8Array> {
  const voice = IVR_DEFAULT_VOICES[0].voice_id;
  const response = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${encodeURIComponent(voice)}/with-timestamps?output_format=mp3_44100_128`, {
    method: 'POST', headers: { 'xi-api-key': key, 'Content-Type': 'application/json' },
    body: JSON.stringify({ text, model_id: IVR_MODEL_ID, voice_settings: IVR_VOICE_SETTINGS }), signal: AbortSignal.timeout(60_000),
  });
  if (!response.ok) { const reason = await response.text(); console.error('[broker-outreach-voice]', response.status, reason.slice(0, 2000)); throw new Error(`יצירת ההקלטה נכשלה (${response.status})`); }
  const reader = response.body?.getReader();
  if (!reader) throw new Error('voice_incomplete: הספק לא החזיר הקלטה');
  const chunks: Uint8Array[] = []; let length = 0;
  while (true) {
    const part = await reader.read(); if (part.done) break;
    length += part.value.byteLength;
    if (length > 8 * 1024 * 1024) { await reader.cancel(); throw new Error('ההקלטה גדולה מדי'); }
    chunks.push(part.value);
  }
  const expected = response.headers.get('content-length');
  const encoding = response.headers.get('content-encoding');
  // Fetch decodes compressed bodies, so their decoded byte count need not match
  // the encoded Content-Length. Identity responses retain the strict check.
  if (expected && (!encoding || encoding === 'identity') && Number(expected) !== length) throw new Error('voice_incomplete: הורדת ההקלטה נקטעה');
  const bytes = new Uint8Array(length); let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.length; }
  return decodeCompleteBrokerAudio(JSON.parse(new TextDecoder().decode(bytes)), text);
}