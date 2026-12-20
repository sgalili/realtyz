// Rita's knowledge lists benefits as "🟢 ..." lines, and the model began copying that circle as the opening of
// every reply. A reply never opens with a bare status circle; the rest of the text stays as written.
const STRAY_OPENING = /^\s*(?:[🟢🔴🟡🟠🔵🟣🟤⚫⚪]\uFE0F?\s*)+/u;

export function stripStrayReplyPrefix(text: string): string {
  const s = String(text ?? '');
  const out = s.replace(STRAY_OPENING, '');
  return out.trim() ? out : s;
}
