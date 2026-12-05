import { z } from 'zod';

export const whatsappActionsSchema = z.object({ call: z.boolean(), chat: z.boolean(), ivr: z.boolean(), topic: z.string().max(1000) });
export type WhatsAppActions = z.infer<typeof whatsappActionsSchema>;
export const emptyWhatsAppActions: WhatsAppActions = { call: false, chat: false, ivr: false, topic: '' };
export const WA_MEDIA_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'video/mp4', 'video/3gpp', 'audio/mpeg', 'audio/mp4', 'audio/ogg', 'audio/aac', 'application/pdf', 'application/msword', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', 'application/vnd.ms-excel', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'application/vnd.ms-powerpoint', 'application/vnd.openxmlformats-officedocument.presentationml.presentation', 'text/plain', 'text/csv'] as const;
export const WA_MEDIA_MAX_BYTES = 25 * 1024 * 1024;
export const waMediaSchema = z.object({ path: z.string().max(300).regex(/^[a-f0-9-]{36}\/[a-f0-9-]{36}\.[a-z0-9]{1,8}$/), name: z.string().min(1).max(200), mime: z.enum(WA_MEDIA_TYPES), size: z.number().int().min(1).max(WA_MEDIA_MAX_BYTES) });
export type WaCampaignMedia = z.infer<typeof waMediaSchema>;
export function campaignNameFromContent(content: string): string { return content.trim().split(/\r?\n/)[0]?.trim().slice(0, 100) ?? ''; }
export function acceptsWaMedia(mime: string, size: number, story = false): boolean {
  return size > 0 && size <= WA_MEDIA_MAX_BYTES && WA_MEDIA_TYPES.some(type => type === mime) && (!story || mime.startsWith('image/') || mime === 'video/mp4' || mime === 'video/3gpp');
}