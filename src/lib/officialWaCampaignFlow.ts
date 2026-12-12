import { z } from 'zod';

export const officialWaCampaignSession = z.object({
  recipientMode: z.enum(['contacts', 'paste', 'file', '']),
  pasteText: z.string(),
  pastedNumbers: z.array(z.string()),
  waTemplate: z.object({ name: z.string(), language: z.string(), body_params: z.array(z.string()) }).nullable(),
  messageBody: z.string(),
  waTemplateBody: z.string(),
  waActiveConversation: z.boolean(),
  waAudienceTargets: z.array(z.object({ id: z.string().nullable(), full_name: z.string().nullable(), phone_number: z.string().nullable(), city: z.string().nullable(), email: z.string().nullable() })),
  recipientSource: z.string().nullable(),
  totalRecipients: z.number().nonnegative(),
  delivery: z.object({ enabled: z.boolean(), dailyLimit: z.number(), start: z.string(), end: z.string(), delayMin: z.number(), delayMax: z.number() }).optional(),
});

export function officialWaSessionKey(user: string, workspace: string) {
  return `toraff:official-wa-campaign:${user}:${workspace}`;
}

export function officialWaSendReady(connected: boolean, count: number, body: string, template: boolean, active: boolean, priceReady: boolean) {
  return connected && count > 0 && !!body.trim() && (template || active) && priceReady;
}
export function isOfficialCampaign(channel: string | undefined): boolean {
  return channel === "whatsapp";
}
