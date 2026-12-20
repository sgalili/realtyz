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

/** HTML codes in a page title, decoded even when encoded twice; a code cut off at the end is dropped. */
export const decodeEntities = (value: string) => {
  let v = value;
  for (let i = 0; i < 3; i++) {
    const next = v.replace(/&amp;/g, '&').replace(/&#x([0-9a-f]+);?/gi, (_, h) => { const n = parseInt(h, 16); return n > 0 && n < 0x110000 ? String.fromCodePoint(n) : ''; }).replace(/&#(\d+);?/g, (_, d) => { const n = Number(d); return n > 0 && n < 0x110000 ? String.fromCodePoint(n) : ''; }).replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>');
    if (next === v) break;
    v = next;
  }
  return v.replace(/&#?x?[0-9a-f]*$/i, '').replace(/#&\s*$/, '').trim();
};
const meta = (html: string, prop: string) => {
  const tag = html.match(new RegExp(`<meta[^>]*property=["']${prop}["'][^>]*>`, 'i'))?.[0] ?? '';
  const content = tag.match(/content="([^"]*)"/i)?.[1] ?? tag.match(/content='([^']*)'/i)?.[1] ?? '';
  return decodeEntities(content);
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
