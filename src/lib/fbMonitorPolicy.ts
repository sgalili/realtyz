import { z } from 'zod';
export const MONITOR_INTENTS = { any: 'כל הכוונות', buy: 'מחפש לקנות', rent: 'מחפש לשכור', sell_private: 'מוכר ללא תיווך', recommendation: 'מבקש המלצה' } as const;
export const MONITOR_MODES = { manual: 'כבוי', autopilot: 'טייס אוטומטי', copilot: 'חצי אוטומט' } as const;
export const ruleInput = z.object({
  name: z.string().trim().min(1).max(100), keywords: z.array(z.string().trim().min(1).max(300)).min(1).max(50),
  exclude_keywords: z.array(z.string().trim().min(1).max(100)).max(50), cities: z.array(z.string()).max(50),
  intent: z.enum(['any','buy','rent','sell_private','recommendation']), scan_scope: z.enum(['groups','page','both']),
  group_scope: z.enum(['connected','replace','append']), extra_group_ids: z.array(z.string()).max(200), page_ids: z.array(z.string().regex(/^\d+$/)).max(50),
  deal_type: z.enum(['any','sale','rent']), budget_min: z.number().nonnegative().nullable(), budget_max: z.number().nonnegative().nullable(),
  scan_days: z.union([z.literal(0), z.literal(1), z.literal(3), z.literal(7)]).optional(), treatment: z.enum(['alert','self','copilot','copilot_rita','autopilot']).optional(),
}).refine(r => r.budget_min === null || r.budget_max === null || r.budget_max >= r.budget_min, 'התקציב המרבי קטן מהמינימלי');
export function facebookSourceUrl(value: unknown): string | null {
  try { const u = new URL(String(value)); return u.protocol === 'https:' && (u.hostname === 'facebook.com' || u.hostname.endsWith('.facebook.com')) ? u.href : null; } catch { return null; }
}
export function shouldSendMonitorReply(mode: string, explicitApproval: boolean): boolean { return mode === 'autopilot' || explicitApproval; }
export function hasVerifiedRecipient(thread: string | null): boolean { return typeof thread === 'string' && /^\d+$/.test(thread); }