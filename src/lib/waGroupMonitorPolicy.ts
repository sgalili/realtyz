import { z } from 'zod';
export const WA_MONITOR_MODES = { manual: 'כבוי', autopilot: 'טייס אוטומטי', copilot: 'חצי אוטומט' } as const;
export type WaMonitorMode = keyof typeof WA_MONITOR_MODES;
export const waRuleInput = z.object({
  name: z.string().trim().min(1).max(120),
  keywords: z.array(z.string().trim().min(1).max(300)).min(1).max(20),
  enabled: z.boolean().default(true),
  group_ids: z.array(z.string().regex(/^[\d-]+@g\.us$/)).max(200).default([]),
  scan_days: z.union([z.literal(0), z.literal(1), z.literal(3), z.literal(7)]).default(1),
  treatment: z.enum(['alert', 'self', 'copilot', 'copilot_rita', 'autopilot']).default('alert'),
});
export function normalizeHebrew(value: string): string {
  return value.normalize('NFKC').replace(/[\u0591-\u05C7]/g, '').toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, ' ').replace(/\s+/g, ' ').trim();
}
/** A keyword matches only when every word in it appears in the message; no guessing or synonyms. */
export function matchKeywords(content: string, keywords: readonly string[]): string[] {
  const tokens = normalizeHebrew(content).split(' ').filter(Boolean);
  const prefixed = (token: string, word: string) => [1, 2].some(n => token.length === word.length + n && token.endsWith(word) && /^[ובהלמשכ]+$/.test(token.slice(0, n)));
  const has = (word: string) => tokens.some(token => token === word || prefixed(token, word));
  return keywords.filter(keyword => {
    const words = normalizeHebrew(keyword).split(' ').filter(Boolean);
    return words.length > 0 && words.every(has);
  });
}
export type WaIncoming = { messageId: string; groupId: string; groupName: string | null; senderChatId: string | null; senderName: string | null; content: string; messageAt: string | null };
function rec(value: unknown): Record<string, unknown> { return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {}; }
/** Keeps only text messages from WhatsApp groups (chat ids ending in @g.us). */
export function parseGroupMessages(raw: unknown): WaIncoming[] {
  if (!Array.isArray(raw)) return [];
  const out: WaIncoming[] = [];
  for (const item of raw.map(rec)) {
    const groupId = String(item['chatId'] ?? '');
    const messageId = String(item['idMessage'] ?? '');
    if (!/^[\d-]+@g\.us$/.test(groupId) || !messageId) continue;
    const content = String(item['textMessage'] ?? rec(item['extendedTextMessage'])['text'] ?? item['caption'] ?? '').trim();
    if (!content) continue;
    const sender = String(item['senderId'] ?? '');
    const ts = Number(item['timestamp']);
    out.push({ messageId, groupId, groupName: typeof item['chatName'] === 'string' ? item['chatName'] : null, senderChatId: /^\d+@c\.us$/.test(sender) ? sender : null, senderName: String(item['senderContactName'] || item['senderName'] || '') || null, content: content.slice(0, 4000), messageAt: Number.isFinite(ts) && ts > 0 ? new Date(ts * 1000).toISOString() : null });
  }
  return out;
}
/** Longer scans read at most this many groups' history, to keep a scan quick. */
export const WA_HISTORY_GROUP_LIMIT = 30;
export function dedupeMessages(messages: WaIncoming[]): WaIncoming[] {
  const seen = new Set<string>();
  return messages.filter(m => !seen.has(m.messageId) && !!seen.add(m.messageId));
}
/** 0 means all of the history the line keeps; scans read it as about ten years. */
export function scanWindowDays(days: number): number { return days === 0 ? 3650 : days; }
/** Keeps messages from the last N days; a message without a time is kept. */
export function withinDays(messages: WaIncoming[], days: number, now = Date.now()): WaIncoming[] {
  const since = now - days * 86400000;
  return messages.filter(m => !m.messageAt || Date.parse(m.messageAt) >= since);
}
/** Nothing is sent without an explicit approval click, or a separately recorded autopilot consent. */
export function maySendFinding(mode: WaMonitorMode, explicitApproval: boolean, autopilotConsent: boolean): boolean {
  if (explicitApproval) return true;
  return mode === 'autopilot' && autopilotConsent;
}

export function assertWaActivityRunning(paused: boolean): void {
  if (paused) throw new Error('הפעילות מושהית. יש לאשר חידוש פעילות לפני ניטור או שליחה');
}
