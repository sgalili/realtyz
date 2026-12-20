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

const decode = (v: string) => v.replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16))).replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d))).replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').trim();
const meta = (html: string, prop: string) => {
  const a = html.match(new RegExp(`<meta[^>]+property=["']${prop}["'][^>]+content=["']([^"']*)["']`, 'i'))?.[1];
  const b = html.match(new RegExp(`<meta[^>]+content=["']([^"']*)["'][^>]+property=["']${prop}["']`, 'i'))?.[1];
  return decode(a ?? b ?? '');
};
const GENERIC = /^(whatsapp( group invite)?|הזמנה לקבוצה ב?וואטסאפ|)$/i;

/** Name, photo and description from a public invitation page (its Open Graph tags). Generic WhatsApp titles count as unknown. */
export function parseInvitePage(html: string): { name: string | null; photo: string | null; about: string | null } {
  const name = meta(html, 'og:title');
  const photo = meta(html, 'og:image');
  const about = meta(html, 'og:description');
  return {
    name: name && !GENERIC.test(name) ? name.slice(0, 100) : null,
    photo: /^https:\/\/pps\.whatsapp\.net\//.test(photo) ? photo.slice(0, 1000) : null,
    about: about && !/whatsapp group invite|^הזמנה/i.test(about) ? about.slice(0, 300) : null,
  };
}

export const DISCOVERY_SEARCHES_PER_DAY = 5;
export const DISCOVERY_OPENS_PER_DAY = 10;

export function discoverySearchQuota(unlimited: boolean, used: number, oldest: string | null) {
  return {
    limit: unlimited ? null : DISCOVERY_SEARCHES_PER_DAY,
    remaining: unlimited ? null : Math.max(0, DISCOVERY_SEARCHES_PER_DAY - used),
    availableAt: !unlimited && used >= DISCOVERY_SEARCHES_PER_DAY && oldest
      ? new Date(Date.parse(oldest) + 24 * 3600_000).toISOString() : null,
  };
}
