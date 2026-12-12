import { z } from 'zod';
import { normalizeRitaPhone, concisePublicText } from './ritaVoice';
import type { RitaAdmin } from './ritaVoiceSecurity.server';

export const ritaWhatsappLinksSchema = z.object({
  rita_call_context_id: z.string().uuid(),
  lead_phone: z.string().min(7).max(40),
  first_name: z.string().trim().max(80).optional(),
  property_ids: z.array(z.string().uuid()).min(1).max(3),
  confirmed: z.literal(true),
}).strict();

export function authorizeRitaLinkRequest(context: { lead_phone: string | null; workspace_owner_id: string | null; status: string; dynamic_variables: unknown; source_context: unknown }, input: z.infer<typeof ritaWhatsappLinksSchema>) {
  const variables = (context.dynamic_variables ?? {}) as Record<string, unknown>;
  const source = (context.source_context ?? {}) as Record<string, unknown>;
  if (!context.workspace_owner_id || !['active', 'pending', 'initiated', 'queued'].includes(context.status)) throw new Error('Invalid active call context');
  if (variables['is_test_call'] === true || variables['is_test_call'] === 'true') throw new Error('Invalid: test calls cannot send WhatsApp messages');
  const phone = normalizeRitaPhone(context.lead_phone);
  if (!phone || normalizeRitaPhone(input.lead_phone) !== phone) throw new Error('Invalid caller phone');
  const matched = Array.isArray(source['searched_property_ids']) ? source['searched_property_ids'] : [];
  if (input.property_ids.some(id => !matched.includes(id))) throw new Error('Invalid: property was not returned by this call search');
  return phone;
}

export function buildRitaPropertyLinksMessage(name: string, rows: Array<{ id: string; title: string; price: number | null; deal_type: string }>): string {
  return [`שלום${name ? ` ${concisePublicText(name, 80)}` : ''}, כאן ריטה מטוֹרָאף.`, 'בהמשך לבקשה בשיחה, אלו הקישורים לנכסים שעליהם דיברנו:', '',
    ...rows.flatMap((row, index) => [`${index + 1}. ${row.title}`, row.price ? `מחיר: ₪${row.price.toLocaleString('he-IL')}${row.deal_type === 'rent' ? ' לחודש' : ''}` : 'מחיר לא צוין', `https://toraff.co.il/p/${row.id}`, ''])].join('\n').trim();
}

export async function sendRitaWhatsappLinks(admin: RitaAdmin, raw: unknown) {
  const input = ritaWhatsappLinksSchema.parse(raw);
  const { data: context, error: contextError } = await admin.from('rita_call_contexts').select('*').eq('id', input.rita_call_context_id).single();
  if (contextError || !context) throw new Error('Missing call context');
  const phone = authorizeRitaLinkRequest(context, input);
  const ids = [...new Set(input.property_ids)].sort();
  const { data: properties, error } = await admin.from('listings').select('id,property_title,address,asking_price,deal_type')
    .in('id', ids).eq('status', 'live').is('canonical_duplicate_of', null).or('is_published.eq.true,affiliate_enabled.eq.true').limit(3);
  if (error) throw error;
  if (properties?.length !== ids.length) throw new Error('Invalid: property is no longer public');
  const name = context.full_name?.trim().split(/\s+/)[0] || input.first_name || '';
  const message = buildRitaPropertyLinksMessage(name, properties.map(row => ({ id: row.id, title: concisePublicText(row.property_title || row.address, 140), price: row.asking_price, deal_type: row.deal_type || '' })));
  // Voice model flags are not human approval of the full rendered body.
  return { success: false, status: 'approval_required', message: `האם התכוונת שאשלח עכשיו הודעת וואטסאפ אל ${phone}?\n\n${message}\n\nההודעה לא נשלחה. נדרש אישור מפורש בחלון הלקוחות במערכת.` };
}
