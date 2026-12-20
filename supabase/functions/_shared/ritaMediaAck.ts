// Rita's instant acknowledgement when a file reaches her, shared by the official WhatsApp and the in-app chat.

export type InboundMediaKind = 'image' | 'document' | 'audio' | 'video' | 'sticker';

/** Which kind a file is, by its mime type (in-app attachments). */
export function mediaKindOf(mime: string): InboundMediaKind {
  const m = String(mime || '').toLowerCase();
  if (m.startsWith('image/')) return 'image';
  if (m.startsWith('audio/')) return 'audio';
  if (m.startsWith('video/')) return 'video';
  return 'document';
}

export const NOUN: Record<InboundMediaKind, string> = { image: 'התמונה', document: 'הקובץ', audio: 'ההודעה הקולית', video: 'הסרטון', sticker: 'המדבקה' };

/** The short text Rita sends the moment a file arrives, before the full answer (stickers get none). */
export function mediaAckText(kind: InboundMediaKind, count = 1): string {
  if (count > 1) return `קיבלתי את ${count} הקבצים, בודקת אותם עכשיו`;
  if (kind === 'audio') return 'קיבלתי את ההודעה הקולית, מקשיבה לה עכשיו';
  if (kind === 'document') return 'קיבלתי את הקובץ, קוראת אותו עכשיו';
  if (kind === 'video') return 'קיבלתי את הסרטון, רגע אחד';
  return 'קיבלתי את התמונה, בודקת אותה עכשיו';
}

/** Short and honest when a file could not be opened; the conversation goes on. */
export function mediaFailText(kind: InboundMediaKind): string {
  return `לא הצלחתי לפתוח את ${NOUN[kind]}. אפשר לשלוח שוב, או לכתוב לי במילים מה צריך?`;
}
