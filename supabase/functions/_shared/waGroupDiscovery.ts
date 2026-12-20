/** Public WhatsApp group invitations found in text. A code is 16 to 32 letters and digits. */
const INVITE_RE = /chat\.whatsapp\.com\/(?:invite\/)?([A-Za-z0-9]{16,32})/g;

export function extractInviteCodes(text: string): string[] {
  const out = new Set<string>();
  for (const m of String(text ?? '').matchAll(INVITE_RE)) out.add(m[1]);
  return [...out];
}

/** The words around an invitation, so Rita can tell what the group is about. */
export function contextAround(text: string, code: string, size = 280): string {
  const i = text.indexOf(code);
  if (i < 0) return '';
  return text.slice(Math.max(0, i - size), i + code.length + 80).replace(/\s+/g, ' ').trim();
}

/** Search phrases for public group invitations: plain web, Telegram posts, and group directories. */
export function discoveryQueries(keywords: string[], area: string): string[] {
  const k = keywords.map(w => w.trim()).filter(Boolean).slice(0, 4).join(' ');
  const where = area.trim();
  const base = [k, where].filter(Boolean).join(' ');
  return [
    `"chat.whatsapp.com" ${base}`,
    `קבוצת וואטסאפ ${base}`,
    `קבוצות וואטסאפ נדל"ן ${base}`,
    `site:t.me "chat.whatsapp.com" ${base}`,
  ];
}

export const DISCOVERY_SEARCHES_PER_DAY = 5;
export const DISCOVERY_OPENS_PER_DAY = 10;
