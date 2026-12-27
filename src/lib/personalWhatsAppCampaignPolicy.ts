import { z } from 'zod';
import { campaignNameFromContent, waMediaSchema } from './whatsappCampaignOptions';

export const PERSONAL_WA_LIMITS = { batch: 25, daily: 100, statusDaily: 3, minGapSeconds: 20, maxGapSeconds: 60, campaignGapMinutes: 5 } as const;
export const personalWaCampaignInput = z.object({
  workspace: z.string().uuid(), accountId: z.string().uuid().optional(), batch: z.string().uuid(), kind: z.enum(['group', 'status', 'contact']),
  targets: z.array(z.object({ id: z.string().max(100), name: z.string().max(200) })).min(1).max(PERSONAL_WA_LIMITS.batch),
  campaignName: z.string().trim().max(100).optional(),
  followup: z.object({ mode: z.enum(['off', 'semi', 'autopilot']), identity: z.enum(['self', 'rita']) }).optional(),
  message: z.string().trim().max(4000), acknowledged: z.literal(true), statusGroups: z.array(z.string().regex(/^[\d-]+@g\.us$/)).max(200).optional(), statusParticipants: z.array(z.string().regex(/^972\d{8,9}@c\.us$/)).max(5000).optional(), immediate: z.boolean().optional(), media: waMediaSchema.optional(),
  repeat: z.object({ engine: z.enum(['group', 'status']).optional(), everyHours: z.number().int().min(1).max(24 * 30), batches: z.array(z.string().uuid()).min(1).max(9), variations: z.array(z.string().trim().min(1).max(4000)).max(9).optional(), media: z.array(waMediaSchema).max(9).optional() }).optional(),
}).superRefine((value, context) => {
  if (value.kind === 'status' && (value.targets.length !== 1 || value.targets[0]?.id !== 'status' || value.message.length > 500)) context.addIssue({ code: 'custom', message: 'סטורי מוגבל ל-500 תווים ולפרסום אחד' });
  if (value.kind === 'group' && value.targets.some(target => !/^[\d-]+@g\.us$/.test(target.id))) context.addIssue({ code: 'custom', message: 'יש לבחור קבוצות מחוברות בלבד' });
  if (value.kind === 'contact' && value.targets.some(target => !/^972\d{8,9}@c\.us$/.test(target.id))) context.addIssue({ code: 'custom', message: 'יש לבחור מספרים ישראליים תקינים בלבד' });
  if (new Set(value.targets.map(target => target.id)).size !== value.targets.length) context.addIssue({ code: 'custom', message: 'אין לבחור קבוצה פעמיים' });
  if (value.repeat && value.kind === 'contact') context.addIssue({ code: 'custom', message: 'חזרתיות זמינה רק לקבוצות ולסטורי' });
  if (value.repeat?.engine && value.repeat.engine !== value.kind) context.addIssue({ code: 'custom', message: 'פרסום חוזר לקבוצות ולסטורי דורש תהליכים נפרדים' });
  if (value.repeat && new Set([value.batch, ...value.repeat.batches]).size !== value.repeat.batches.length + 1) context.addIssue({ code: 'custom', message: 'מזהי חזרה כפולים' });
  if (value.repeat?.variations && value.repeat.variations.length !== value.repeat.batches.length) context.addIssue({ code: 'custom', message: 'מספר הניסוחים חייב להתאים למספר הפרסומים החוזרים' });
  if (value.kind === 'status' && value.repeat?.variations?.some(text => text.length > 500)) context.addIssue({ code: 'custom', message: 'סטורי מוגבל ל-500 תווים' });
  if (!value.message && !value.media) context.addIssue({ code: 'custom', message: 'יש להשלים את תוכן ההודעה או לצרף הקלטה' });
  if (value.repeat?.media?.some(item => !item.path.startsWith(`${value.workspace}/`))) context.addIssue({ code: 'custom', message: 'הקובץ אינו שייך לחשבון שלך' });
  if (value.media && !value.media.path.startsWith(`${value.workspace}/`)) context.addIssue({ code: 'custom', message: 'הקובץ אינו שייך לחשבון שלך' });
  if (value.kind === 'status' && value.media && !value.media.mime.startsWith('image/') && !value.media.mime.startsWith('video/')) context.addIssue({ code: 'custom', message: 'סטורי תומך בתמונה או בווידאו בלבד' });
}).transform(value => ({ ...value, campaignName: campaignNameFromContent(value.message) }));
export type PersonalWaCampaignInput = z.infer<typeof personalWaCampaignInput>;
export function personalWaGap(random: number) {
  return PERSONAL_WA_LIMITS.minGapSeconds + Math.floor(Math.max(0, Math.min(0.999999, random)) * (PERSONAL_WA_LIMITS.maxGapSeconds - PERSONAL_WA_LIMITS.minGapSeconds + 1));
}
export function personalWaNextTime(scheduled: string, gate: string | null) {
  return new Date(Math.max(Date.parse(scheduled), gate ? Date.parse(gate) : 0)).toISOString();
}
/** Israeli phone (any common format) → Green API personal chat id, or null. */
export function personalWaContactId(raw: unknown): string | null {
  let d = String(raw ?? '').replace(/\D/g, '');
  if (d.startsWith('00972')) d = d.slice(2);
  if (d.startsWith('0')) d = `972${d.slice(1)}`;
  else if (/^5\d{8}$/.test(d)) d = `972${d}`;
  return /^972\d{8,9}$/.test(d) ? `${d}@c.us` : null;
}
