import { createServerFn } from '@tanstack/react-start';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';
import { z } from 'zod';
import { clientPropertyOwnerKind } from './clientTypePresentation';

export type ClientMatch = { leadId: string; name: string; kind: string; phone: string | null; reasons: string[]; score: number };
export type ClientMatchResult = { property: { title: string; city: string; price: number | null; dealType: string } | null; matches: ClientMatch[]; skippedMissingData: number; checked: number; missingPropertyFacts: string[] };

/** Exact buyer/renter matches for one property (a listing or a seller/landlord card), under caller RLS. */
export const matchClientsForProperty = createServerFn({ method:'POST' }).middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ workspaceId:z.string().uuid(), listingId:z.string().uuid().optional(), leadId:z.string().uuid().optional() }).refine(v => !!v.listingId !== !!v.leadId).parse(input))
  .handler(async ({ data, context }): Promise<ClientMatchResult> => {
    const { normalizeBuyerProperty, strictPropertyMatch, missingCriticalCriteria } = await import('./buyerMatching');
    const { mergeChatRequirements, dealTypeForKind } = await import('./clientRequirements.server');
    const db = context.supabase;
    let row: Record<string, unknown>;
    if (data.listingId) {
      const listing = await db.from('listings').select('id,property_title,address,city,neighborhood,asking_price,rooms,sqm,deal_type,features,description,media_photos,source_url,floor,parking,elevator,available_from,attributes').eq('id', data.listingId).eq('workspace_owner_id', data.workspaceId).maybeSingle();
      if (listing.error || !listing.data) throw new Error('הנכס אינו זמין במרחב העבודה');
      row = listing.data as unknown as Record<string, unknown>;
    } else {
      const lead = await db.from('leads').select('id,city,neighborhood,address,deal_type,preferences,lead_category').eq('id', data.leadId!).eq('workspace_owner_id', data.workspaceId).maybeSingle();
      if (lead.error || !lead.data) throw new Error('הכרטיס אינו זמין במרחב העבודה');
      const prefs = (lead.data.preferences && typeof lead.data.preferences === 'object' ? lead.data.preferences : {}) as Record<string, unknown>;
      const kind = clientPropertyOwnerKind(prefs['lead_kind'], lead.data.lead_category);
      if (!kind) throw new Error('התאמת לקוחות זמינה לכרטיסי מוכרים ומשכירים');
      row = { ...prefs, id:lead.data.id, city:prefs['city'] ?? lead.data.city, neighborhood:prefs['neighborhood'] ?? lead.data.neighborhood, address:prefs['address'] ?? lead.data.address, price:prefs['asking_price'] ?? prefs['price'] ?? prefs['budget_max'], deal_type:dealTypeForKind(kind) };
    }
    const property = normalizeBuyerProperty(row, 'crm');
    const missingPropertyFacts = [!property.city && 'עיר', property.price === null && 'מחיר', !property.deal_type && 'סוג עסקה'].filter(Boolean) as string[];
    const summary = { title:property.title || property.address, city:property.city, price:property.price, dealType:property.deal_type };
    if (missingPropertyFacts.length) return { property:summary, matches:[], skippedMissingData:0, checked:0, missingPropertyFacts };
    const wanted = property.deal_type === 'rent' ? 'renter' : 'buyer';
    const leads = await (db.from('leads') as any).select('id,full_name,phone_number,city,neighborhood,preferences,lead_category').eq('workspace_owner_id', data.workspaceId).eq('is_demo', false).eq('lead_category', wanted).limit(2000);
    if (leads.error) throw new Error('טעינת הלקוחות נכשלה');
    const matches: ClientMatch[] = [];
    let skipped = 0;
    for (const lead of (leads.data ?? []) as Record<string, any>[]) {
      const prefs = (lead['preferences'] ?? {}) as Record<string, unknown>;
      const card = { ...prefs, ...(lead['city'] && !prefs['city'] && !prefs['cities'] ? { city:lead['city'] } : {}), deal_type:property.deal_type };
      const criteria = mergeChatRequirements(card, prefs['chat_requirements'] as Record<string, unknown> | undefined);
      if (missingCriticalCriteria(criteria).length) { skipped++; continue; }
      const exact = strictPropertyMatch(criteria, property);
      if (exact.matches) matches.push({ leadId:String(lead['id']), name:String(lead['full_name'] ?? ''), kind:wanted, phone:/^972\d{8,9}$/.test(String(lead['phone_number'] ?? '')) ? String(lead['phone_number']) : null, reasons:exact.reasons, score:exact.reasons.length });
    }
    matches.sort((a, b) => b.score - a.score);
    return { property:summary, matches, skippedMissingData:skipped, checked:(leads.data ?? []).length, missingPropertyFacts:[] };
  });
