// Facebook DOM scrapes sometimes capture the member line or a notification
// instead of the group's title. These helpers recover the real name/count.
const MARKS = /[\u200e\u200f\u202a-\u202e]/g;
const MEMBER_LINE = /^\s*([\d.,]+)\s*([KkMm]|אלף|מיליון)?\s*(?:חברים|members)/;
const ACTIVITY_ONLY = /^(?:last\s+active\b|פעילה?\s+לאחרונה)/iu;
const ACTIVITY_SUFFIX = /\s*(?:[·•|]\s*)?(?:last\s+active\b.*|פעילה?\s+לאחרונה.*)$/iu;
const UNSAFE_TITLE_CONTROLS = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g;

export function memberCountFromText(value: string | null | undefined): number | null {
  const m = String(value ?? '').replace(MARKS, '').match(MEMBER_LINE);
  if (!m) return null;
  const unit = (m[2] || '').toLowerCase();
  const factor = unit === 'm' || unit === 'מיליון' ? 1_000_000 : unit === 'k' || unit === 'אלף' ? 1_000 : 1;
  const n = Math.round(Number(m[1].replace(/,/g, '')) * factor);
  return Number.isFinite(n) ? n : null;
}

/** Returns a clean group title, or null when the scraped text is not a title. */
export function cleanGroupName(value: string | null | undefined): string | null {
  for (const rawLine of String(value ?? '').split(/\n+/)) {
    const line = rawLine.replace(MARKS, '').replace(UNSAFE_TITLE_CONTROLS, '').replace(/\s+/g, ' ').trim();
    if (!line || MEMBER_LINE.test(line) || ACTIVITY_ONLY.test(line)) continue;
    const text = line.replace(ACTIVITY_SUFFIX, '').trim();
    if (!text || ACTIVITY_ONLY.test(text)) continue;
    const quoted = text.match(/["“״]([^"”״]{2,})["”״]/);
    if (quoted && /בקבוצה|group/i.test(text)) return quoted[1].replace(/\.{3}$|…$/, '').trim();
    return text;
  }
  return null;
}
