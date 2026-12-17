/** Hebrew name variants for a forgiving search: וויטמן/ויטמן, עמנואל/אמנואל, נועה/נועא, quotes and geresh ignored. */
export function nameVariants(token: string): string[] {
  const t = token.replace(/["״'׳]/g, "").trim();
  if (t.length < 2) return [];
  const out = new Set<string>([t]);
  const add = (v: string) => { if (v.length >= 2) out.add(v); };
  for (const v of [...out]) { add(v.replace(/וו/g, "ו")); add(v.replace(/יי/g, "י")); }
  for (const v of [...out]) {
    if (/^[אע]/.test(v)) add(v.slice(1)); // the first letter alone carries the א/ע doubt: match the rest
    if (/[הא]$/.test(v)) add(v.slice(0, -1));
  }
  return [...out];
}

/** Tokens of a free text search, without PostgREST control characters. */
export function searchTokens(text: string): string[] {
  return text.replace(/[%,()*]/g, " ").split(/\s+/).map(t => t.trim()).filter(t => t.length >= 2).slice(0, 4);
}

/** How many of the query tokens a name matches through any variant. */
export function tokenScore(name: string, tokens: string[]): number {
  const n = String(name ?? "").replace(/["״'׳]/g, "").replace(/וו/g, "ו").replace(/יי/g, "י");
  return tokens.filter(t => nameVariants(t).some(v => n.includes(v.replace(/וו/g, "ו").replace(/יי/g, "י")))).length;
}
