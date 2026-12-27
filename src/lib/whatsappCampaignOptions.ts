import { z } from 'zod';
import { agorotToCredits } from './credits';

export const whatsappActionsSchema = z.object({ call: z.boolean(), chat: z.boolean(), ivr: z.boolean(), topic: z.string().max(1000) });
export type WhatsAppActions = z.infer<typeof whatsappActionsSchema>;
export const emptyWhatsAppActions: WhatsAppActions = { call: false, chat: false, ivr: false, topic: '' };
export const WA_MEDIA_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'video/mp4', 'video/3gpp', 'video/quicktime', 'audio/mpeg', 'audio/mp4', 'audio/ogg', 'audio/aac', 'audio/webm', 'application/pdf', 'application/msword', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', 'application/vnd.ms-excel', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'application/vnd.ms-powerpoint', 'application/vnd.openxmlformats-officedocument.presentationml.presentation', 'text/plain', 'text/csv'] as const;
export const WA_MEDIA_MAX_BYTES = 100 * 1024 * 1024;
export const waMediaSchema = z.object({ path: z.string().max(300).regex(/^[a-f0-9-]{36}\/[a-f0-9-]{36}\.[a-z0-9]{1,8}$/), name: z.string().min(1).max(200), mime: z.enum(WA_MEDIA_TYPES), size: z.number().int().min(1).max(WA_MEDIA_MAX_BYTES) });
export type WaCampaignMedia = z.infer<typeof waMediaSchema>;
export function campaignNameFromContent(content: string): string { return content.trim().split(/\r?\n/)[0]?.trim().slice(0, 100) ?? ''; }
/** Why a file cannot be attached, in plain Hebrew; null when it can. */
export function waMediaProblem(mime: string, size: number, story = false): string | null {
  if (!WA_MEDIA_TYPES.some(type => type === mime)) return 'סוג הקובץ אינו נתמך. אפשר לצרף תמונה, סרטון, הקלטה או מסמך';
  if (size <= 0 || size > WA_MEDIA_MAX_BYTES) return 'הקובץ גדול מ 100MB';
  if (story && !(mime.startsWith('image/') || mime === 'video/mp4' || mime === 'video/3gpp')) return 'בסטורי אפשר לצרף תמונה או סרטון MP4 בלבד';
  return null;
}
export function acceptsWaMedia(mime: string, size: number, story = false): boolean {
  return size > 0 && size <= WA_MEDIA_MAX_BYTES && WA_MEDIA_TYPES.some(type => type === mime) && (!story || mime.startsWith('image/') || mime === 'video/mp4' || mime === 'video/3gpp');
}
export function whatsappActionPrice(action: 'call' | 'chat' | 'ivr', prices: { action_key: string; price_agorot: number; unit_he: string }[]) {
  const row = prices.find(price => price.action_key === (action === 'chat' ? 'rita_chat' : action === 'ivr' ? 'ivr_minute' : 'ai_call_minute'));
  return row && Number.isFinite(row.price_agorot) ? { credits: agorotToCredits(row.price_agorot), unit: row.unit_he } : null;
}

export function canEnableWhatsAppAction(consent: boolean, price: { credits: number } | null, pricingFailed: boolean) {
  return consent && !pricingFailed && price !== null && Number.isFinite(price.credits) && price.credits >= 0;
}
