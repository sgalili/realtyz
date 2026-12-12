import { z } from 'zod';
import { waMediaSchema, whatsappActionsSchema } from './whatsappCampaignOptions';

const recipient = z.object({ id: z.string(), name: z.string() });
export const personalWaLocalDraftSchema = z.object({
  source: z.string(), kind: z.enum(['contact', 'group', 'status']), message: z.string(), selected: z.array(z.string()),
  contactSource: z.enum(['whatsapp', 'excel']), excelContacts: z.array(recipient), systemContacts: z.array(recipient),
  filter: z.string(), paste: z.string(), repeatOn: z.boolean(), repeatEvery: z.number(), repeatUnit: z.enum(['hours', 'days']), repeatTimes: z.number(),
  repeatEngines: z.object({ group: z.object({ enabled: z.boolean(), every: z.number(), unit: z.enum(['hours', 'days']), times: z.number() }), status: z.object({ enabled: z.boolean(), every: z.number(), unit: z.enum(['hours', 'days']), times: z.number() }) }).optional(),
  template: z.object({ name: z.string(), language: z.string(), body_params: z.array(z.string()) }).nullable(),
  property: z.object({ id: z.string(), property_title: z.string().nullable(), address: z.string().nullable(), city: z.string().nullable(), rooms: z.number().nullable().optional(), sqm: z.number().nullable().optional(), asking_price: z.number().nullable().optional(), deal_type: z.string().nullable().optional() }).nullable(),
  actions: whatsappActionsSchema, media: waMediaSchema.optional(), activeConversation: z.boolean(), batch: z.string().nullable(),
  submitted: z.object({ batches: z.array(z.string()), expected: z.number(), fingerprint: z.string() }).nullable(),
  session: z.object({ step: z.number().int().min(0).max(3), reachedStep: z.number().int().min(0).max(3), contentChoice: z.string(), contentValidationAttempted: z.boolean(), storyAll: z.boolean(), storyPicked: z.array(z.string()), storySearch: z.string(), sendNow: z.boolean(), recipientsOpen: z.boolean(), selectedByAccount: z.record(z.string(), z.array(z.string())).optional(), selectedAccountIds: z.array(z.string()).optional() }).optional(),
});
export type PersonalWaLocalDraft = z.infer<typeof personalWaLocalDraftSchema>;
export function personalWaDraftForEntry(saved: PersonalWaLocalDraft | null, newEntry: boolean) {
  return newEntry && saved?.submitted ? null : saved;
}
export function personalWaDraftKey(user: string, workspace: string, instance: string) {
  return `toraff:personal-wa-draft:${user}:${workspace}:${instance}`;
}
export function readPersonalWaLocalDraft(storage: Pick<Storage, 'getItem'>, key: string) {
  try { const parsed = personalWaLocalDraftSchema.safeParse(JSON.parse(storage.getItem(key) ?? 'null')); return parsed.success ? parsed.data : null; } catch { return null; }
}
export function personalWaDraftSent(submitted: NonNullable<PersonalWaLocalDraft['submitted']>, jobs: { batch: string | null; status: string }[]) {
  const matching = jobs.filter(job => job.batch && submitted.batches.includes(job.batch));
  return matching.length === submitted.expected && matching.every(job => job.status === 'completed');
}