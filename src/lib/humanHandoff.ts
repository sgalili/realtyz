// Detects an explicit request for a human representative in any Rita channel.
const PATTERNS = [
  /נציג(?:ה)?/,
  /(?:לדבר|לשוחח)\s+עם\s+(?:בן\s*אדם|אדם|מישהו|מתווך|מתווכת)/,
  /(?:בן\s*אדם|אדם)\s+אמיתי/,
  /(?:תעביר|תעבירי|להעביר|תעבירו)\s+(?:אותי\s+)?(?:ל(?:בן\s*אדם|מתווך|מתווכת|מישהו|צוות))/,
  /\b(?:human|real person|live agent|representative)\b/i,
];

export function isHumanHandoffRequest(text: string): boolean {
  const value = String(text ?? '').slice(0, 2000);
  return PATTERNS.some(pattern => pattern.test(value));
}

export type HandoffTurn = { role: string; content: string };

/** Short deterministic summary of the latest turns, without another AI call. */
export function handoffSummary(turns: HandoffTurn[]): string {
  return turns.slice(-6)
    .map(t => `${t.role === 'user' ? 'לקוח' : 'ריטה'}: ${String(t.content ?? '').replace(/\s+/g, ' ').trim().slice(0, 160)}`)
    .join(' | ')
    .slice(0, 1200);
}
