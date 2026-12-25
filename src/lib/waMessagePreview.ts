/**
 * Readable text for WhatsApp messages that carry no text of their own. Older rows were stored with a bracketed
 * placeholder ("[הודעת WhatsApp]", "[תמונה]"); the raw webhook payload in metadata says what they really were.
 * Nothing shown to the user is ever wrapped in square brackets.
 */
type Raw = Record<string, any> | null | undefined;

const PLACEHOLDERS: Record<string, string> = {
  '[הודעת WhatsApp]': '',
  '[תמונה]': '',
  '[הודעה קולית]': 'הודעה קולית',
  '[וידאו]': 'סרטון',
  '[מסמך]': 'מסמך',
  '[מיקום]': 'מיקום',
};

export function isWaPlaceholder(content: string | null | undefined): boolean {
  return !!content && Object.prototype.hasOwnProperty.call(PLACEHOLDERS, content.trim());
}

/** The text to show for a message: its own text, or what the raw payload says it was. Empty for a bare image. */
export function waMessageText(content: string | null | undefined, raw?: Raw): string {
  const text = String(content ?? '').trim();
  if (!isWaPlaceholder(text)) return text;
  const type = String(raw?.type ?? '');
  if (type === 'reaction') return raw?.reaction?.emoji ? `הגיב ${raw.reaction.emoji}` : 'הסיר תגובה';
  if (type === 'contacts') {
    const names = (Array.isArray(raw?.contacts) ? raw!.contacts : []).map((c: any) => c?.name?.formatted_name).filter(Boolean);
    return names.length ? `איש קשר: ${names.join(', ')}` : 'שיתף איש קשר';
  }
  if (type === 'sticker') return 'סטיקר';
  if (type === 'location') return raw?.location?.name || raw?.location?.address || 'מיקום';
  if (type === 'image') return String(raw?.image?.caption ?? '');
  if (type === 'button') return String(raw?.button?.text ?? '');
  if (type === 'unsupported') return 'הודעה שאינה נתמכת בוואטסאפ';
  return PLACEHOLDERS[text] ?? '';
}

/** The image of a message, if it has one: a WhatsApp Cloud media id (shown through the wa-media proxy) or a direct link. */
export function waMessageImage(raw?: Raw, meta?: Raw): { mediaId: string | null; directUrl: string | null } | null {
  const node = raw?.image ?? raw?.sticker;
  const mediaId = node?.id ? String(node.id) : null;
  const directUrl = typeof meta?.media_url === 'string' && /^https:\/\//.test(meta.media_url) && /image/.test(String(meta?.media_type ?? meta?.mime_type ?? 'image')) ? meta.media_url : (typeof node?.link === 'string' ? node.link : null);
  return mediaId || directUrl ? { mediaId, directUrl } : null;
}
