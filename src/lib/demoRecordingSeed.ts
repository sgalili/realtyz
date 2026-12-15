import { demoContactIdentities, demoPersonas } from './demoIdentities';
import { demoPropertySnapshots } from './demoPropertySnapshots';
import { importCommissionPayload } from './importCommissionDefaults';

/** The only real client in a recording workspace: Yoram Vaknin, a test WhatsApp Shay answers by hand. Every other client keeps a fictional number. */
export const RECORDING_REAL_CONTACT = { name: 'יורם וקנין', phone: '972537929952', email: 'yoram.vaknin@demo.toraff.co.il' } as const;

const uuid = (): string => crypto.randomUUID();
const toIntl = (local: string) => `972${local.replace(/\D/g, '').slice(1)}`;

/** Recording account identity: the demo broker, with a license number no real broker holds. */
export const RECORDING_ACCOUNT = { name: demoPersonas.broker.name, license: '9999999999' } as const;

/** Rows that copy the demo workspace's fictional properties and clients into a real recording workspace. */
export function buildRecordingSeed(owner: string, origin: string) {
  const now = new Date().toISOString();
  const abs = (url: string) => (/^https?:/.test(url) ? url : `${origin}${url.startsWith('/') ? '' : '/'}${url}`);
  const listings = demoPropertySnapshots.map((s, i) => {
    const title = `${s.features.property_type} ${s.rooms} חדרים ב${s.city}`;
    // A published listing must carry a closing fee and lead prices (same defaults as imported ads).
    const { closing: _closing, ...rewards } = importCommissionPayload(s.deal_type, s.price);
    return {
      ...rewards,
      id: uuid(), user_id: owner, owner_id: owner, workspace_owner_id: owner, slug: `demo-rec-${owner.slice(0, 8)}-${i + 1}`,
      property_title: title, description: s.description, long_description: s.description, city: s.city, address: s.address,
      deal_type: s.deal_type, asking_price: s.price, rooms: s.rooms, sqm: s.sqm, floor: s.floor, features: s.features,
      elevator: Boolean((s.features as Record<string, unknown>).elevator ?? true), parking: true,
      media_photos: s.photos.map(abs), image_url: abs(s.photos[0]), status: 'live', is_published: true, source: 'manual',
      created_at: now, updated_at: now,
    };
  });
  let realAssigned = false;
  const leads = demoContactIdentities.map((c, i) => {
    const deal = c.kind === 'buyer' || c.kind === 'seller' ? 'sale' : 'rent';
    const same = listings.filter(l => l.deal_type === deal);
    const linked = same[i % Math.max(1, same.length)] ?? listings[0];
    // The first male buyer becomes Yoram Vaknin with his real test number, so real sends reach only him.
    const useReal = !realAssigned && c.gender === 'male' && c.kind === 'buyer';
    if (useReal) realAssigned = true;
    return {
      id: uuid(), workspace_owner_id: owner, assigned_to: owner, full_name: useReal ? RECORDING_REAL_CONTACT.name : c.name, gender: c.gender,
      phone_number: useReal ? RECORDING_REAL_CONTACT.phone : toIntl(c.phone), email: useReal ? RECORDING_REAL_CONTACT.email : c.email,
      city: c.city, neighborhood: c.neighborhood, operating_area: c.city, profile_picture_url: abs(c.avatar),
      address: c.kind === 'seller' || c.kind === 'landlord' ? `${linked.address}, ${linked.city}` : null,
      // lead_category is computed by the database from preferences.lead_kind.
      deal_type: deal, interest_tag: deal, notes: c.notes, linked_listing_id: linked.id,
      status: ['new', 'qualified', 'contacted'][i % 3], lead_stage: ['new', 'tour', 'negotiation', 'closed'][i % 4], lifecycle_stage: ['lead', 'active', 'active', 'client'][i % 4],
      preferences: { lead_kind: c.kind, rooms: c.rooms, budget: c.budget, notes: c.notes, areas: [c.city] },
      // Never let Rita write on her own in the recording workspace: drafts only.
      rita_mode: 'semi', ai_autopilot: false, is_demo: true, sentiment: 'positive',
      received_at: new Date(Date.now() - (30 - i) * 86400000).toISOString(), created_at: now,
    };
  });
  const owners: Array<[string, string]> = [];
  for (const lead of leads) {
    if ((lead.preferences.lead_kind === 'seller' || lead.preferences.lead_kind === 'landlord') && !owners.some(([id]) => id === lead.linked_listing_id)) owners.push([lead.linked_listing_id, lead.id]);
  }
  const leadListings = leads.map(lead => ({ id: uuid(), lead_id: lead.id, listing_id: lead.linked_listing_id, relation: lead.preferences.lead_kind === 'seller' || lead.preferences.lead_kind === 'landlord' ? 'owner' : 'interested', created_at: now }));
  const persona = demoPersonas.broker;
  const profile = { full_name: persona.name, gender: persona.gender, avatar_url: abs(persona.avatar) };
  return { listings, leads, owners, leadListings, profile };
}
