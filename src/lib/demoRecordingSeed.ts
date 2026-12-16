import { demoContactIdentities, demoPersonas } from './demoIdentities';
import { demoPropertySnapshots } from './demoPropertySnapshots';
import { importCommissionPayload } from './importCommissionDefaults';

/** The only real client in a recording workspace: Yoram Vaknin, a test WhatsApp Shay answers by hand. Every other client keeps a fictional number. */
export const RECORDING_REAL_CONTACT = { name: 'יורם וקנין', phone: '972537929952', email: null } as const;

const uuid = (): string => crypto.randomUUID();
const toIntl = (local: string) => `972${local.replace(/\D/g, '').slice(1)}`;

/** Recording account identity: the demo broker, with a license number no real broker holds. */
export const RECORDING_ACCOUNT = { name: demoPersonas.broker.name, license: '9999999999' } as const;
/** Credits shown everywhere for the recording broker and the public demo broker. */
export const RECORDING_CREDITS = 485;

/** Listing texts that read like real ads: the recording account never says "demo" or "example" anywhere. */
const RECORDING_DESCRIPTIONS = [
  'קוטג׳ מטופח ברחוב שקט: 5 חדרים, גינה פרטית עם פרגולה, סלון מרווח ומטבח פתוח. יחידת הורים בקומה העליונה, ממ״ד וחניה כפולה. כניסה גמישה.',
  'דירת 4 חדרים בבניין בוטיק חדש: מרפסת שמש מערבית, ממ״ד, מעלית שבת ושתי חניות בטאבו. 5 דקות הליכה מהפארק ומבתי הספר.',
  'להשכרה: דירת 3 חדרים משופצת ומרוהטת חלקית, מרפסת קטנה עם נוף ירוק, מזגנים בכל החדרים. מתאימה לזוג, כניסה מיידית.',
  'דירת 5 חדרים בקומה 11 עם נוף פתוח לים: מרפסת 16 מ״ר, יחידת הורים, ממ״ד ושתי חניות. בניין עם לובי מפואר ובריכה.',
  'להשכרה: דירת גן 2.5 חדרים עם חצר פרטית, מטבח חדש ומחסן. שכונה שקטה, קרוב לתחבורה ציבורית ולמרכז המסחרי.',
  'פנטהאוז 4 חדרים עם מרפסת גג של 80 מ״ר ונוף פתוח, מטבח מעוצב, חניה כפולה ומחסן. מפרט טכני גבוה.',
  'דירת 3.5 חדרים מוארת ושמורה, מרפסת שמש, ממ״ד ומעלית. ליד בתי ספר וגני ילדים, כניסה בתיאום.',
  'להשכרה: דופלקס 4 חדרים עם מרפסת גדולה, חדר עבודה ושתי חניות. אפשרות לחוזה ארוך טווח.',
];

/** Rows that copy the demo workspace's fictional properties and clients into a real recording workspace. */
export function buildRecordingSeed(owner: string, origin: string) {
  const now = new Date().toISOString();
  // Bundled headshots get build-specific (or dev server) URLs; stored rows point at the stable copies in public/demo-headshots.
  const abs = (url: string) => {
    const headshot = url.match(/demo-headshots\/(voter-\d{2})[^/]*\.jpg/);
    if (headshot) return `${origin}/demo-headshots/${headshot[1]}.jpg`;
    return /^https?:/.test(url) ? url : `${origin}${url.startsWith('/') ? '' : '/'}${url}`;
  };
  const listings = demoPropertySnapshots.map((s, i) => {
    const title = `${s.features.property_type} ${s.rooms} חדרים ב${s.city}`;
    // A published listing must carry a closing fee and lead prices (same defaults as imported ads).
    const { closing: _closing, ...rewards } = importCommissionPayload(s.deal_type, s.price);
    return {
      ...rewards,
      id: uuid(), user_id: owner, owner_id: owner, workspace_owner_id: owner, slug: `demo-rec-${owner.slice(0, 8)}-${i + 1}`,
      property_title: title, description: RECORDING_DESCRIPTIONS[i] ?? s.description, long_description: RECORDING_DESCRIPTIONS[i] ?? s.description, city: s.city, address: s.address,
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
      phone_number: useReal ? RECORDING_REAL_CONTACT.phone : toIntl(c.phone), email: null,
      city: c.city, neighborhood: c.neighborhood, operating_area: c.city, profile_picture_url: abs(c.avatar),
      address: c.kind === 'seller' || c.kind === 'landlord' ? `${linked.address}, ${linked.city}` : null,
      // lead_category is computed by the database from preferences.lead_kind.
      deal_type: deal, interest_tag: deal, notes: c.notes, linked_listing_id: linked.id,
      status: ['new', 'qualified', 'contacted'][i % 3], lead_stage: ['new', 'tour', 'negotiation', 'closed'][i % 4], lifecycle_stage: ['lead', 'active', 'active', 'client'][i % 4],
      preferences: { lead_kind: c.kind, rooms: c.rooms, budget: c.budget, notes: c.notes, areas: [c.city], recording_seed: true },
      // Never let Rita write on her own in the recording workspace: drafts only.
      // Real rows (not is_demo), or every list and counter would skip them; marked in preferences instead.
      rita_mode: 'semi', ai_autopilot: false, is_demo: false, sentiment: 'positive',
      received_at: new Date(Date.now() - (30 - i) * 86400000).toISOString(), created_at: now,
    };
  });
  const owners: Array<[string, string]> = [];
  for (const lead of leads) {
    if ((lead.preferences.lead_kind === 'seller' || lead.preferences.lead_kind === 'landlord') && !owners.some(([id]) => id === lead.linked_listing_id)) owners.push([lead.linked_listing_id, lead.id]);
  }
  const leadListings = leads.map(lead => ({ id: uuid(), lead_id: lead.id, listing_id: lead.linked_listing_id, relation: lead.preferences.lead_kind === 'seller' || lead.preferences.lead_kind === 'landlord' ? 'owner' : 'interested', created_at: now }));
  const persona = demoPersonas.broker;
  const profile = { full_name: persona.name, gender: persona.gender, avatar_url: abs(persona.avatar), city: 'רעננה', bio: 'מתווך מורשה בשרון ובמרכז, 12 שנות ניסיון בדירות יוקרה ובבתים צמודי קרקע.' };
  return { listings, leads, owners, leadListings, profile };
}

type SeedLead = { id: string; full_name: string | null; phone_number: string | null; preferences: Record<string, unknown> | null };
type SeedListing = { id: string; property_title: string | null; address: string | null; city: string | null; deal_type: string | null };

/** Tours, tasks, call summaries and notes that read like a real week in the office (no "example" wording). */
export function buildRecordingActivity(owner: string, leads: SeedLead[], listings: SeedListing[], now = new Date()) {
  const at = (days: number, hour: number, minute = 0) => { const d = new Date(now); d.setDate(d.getDate() + days); d.setHours(hour, minute, 0, 0); return d.toISOString(); };
  const kind = (l: SeedLead) => String(l.preferences?.['lead_kind'] ?? '');
  const by = (k: string) => leads.filter(l => kind(l) === k);
  const deal = (d: string) => listings.filter(l => l.deal_type === d);
  const buyers = by('buyer'), renters = by('renter'), sellers = by('seller'), landlords = by('landlord');
  const sale = deal('sale'), rent = deal('rent');
  const pick = <T,>(list: T[], i: number) => list.length ? list[i % list.length] : undefined;
  const where = (l?: SeedListing) => l ? [l.address, l.city].filter(Boolean).join(', ') : null;
  const first = (l?: SeedLead) => (l?.full_name ?? '').split(' ')[0] || 'הלקוח';
  const seed = { recording_seed: true };

  const tourPlan: Array<[SeedLead | undefined, SeedListing | undefined, number, number, number, string, string]> = [
    [pick(buyers, 0), pick(sale, 1), 1, 10, 30, 'pending', 'מגיעים עם ההורים, לבדוק חניה ומחסן.'],
    [pick(renters, 0), pick(rent, 0), 1, 17, 0, 'confirmed', 'אישרה בוואטסאפ, מבקשת לראות גם את המרפסת בשעות הערב.'],
    [pick(buyers, 1), pick(sale, 0), 2, 12, 0, 'pending', 'משכנתא מאושרת עקרונית, מחפש להחליט עד סוף החודש.'],
    [pick(renters, 1), pick(rent, 2), 4, 18, 30, 'pending', 'עובדת מהבית, חשוב לה חדר עבודה שקט.'],
    [pick(buyers, 2), pick(sale, 3), 0, 19, 0, 'confirmed', 'ביקור שני, להביא את תוכנית הדירה ונסח טאבו.'],
  ];
  const tours = tourPlan.filter(([lead, listing]) => lead && listing).map(([lead, listing, days, h, m, status, notes]) => ({
    id: uuid(), owner_id: owner, lead_id: lead!.id, listing_id: listing!.id, client_name: lead!.full_name ?? 'לקוח', client_phone: lead!.phone_number ?? '',
    scheduled_at: at(days, h, m), ends_at: at(days, h, m + 45), property_title: listing!.property_title, property_address: where(listing), status, notes,
    // Recording data must never trigger the automatic reminder or feedback messages.
    reminder_sent: true, feedback_sent: true, metadata: seed,
  }));

  const taskPlan: Array<[string, string, string, SeedLead | undefined, SeedListing | undefined, number, number, string]> = [
    ['follow_up', `לחזור ל${first(pick(buyers, 1))} לגבי ההצעה`, 'ביקש לחשוב עד הערב, לבדוק אם המוכר גמיש במחיר ובמועד הכניסה.', pick(buyers, 1), pick(sale, 0), 0, 14, 'high'],
    ['property_matching', `לשלוח ל${first(pick(buyers, 2))} דירות עם נוף לים`, 'שלוש אפשרויות בקומה גבוהה עד 3.7 מיליון, כולל תמונות וסרטון.', pick(buyers, 2), pick(sale, 3), 1, 9, 'medium'],
    ['status_check', 'לבדוק מועד כניסה עם בעל הדירה', 'השוכרים המעוניינים רוצים להיכנס ב־1 לחודש, לוודא שהדירה מתפנה בזמן.', pick(landlords, 0), pick(rent, 0), 1, 11, 'medium'],
    ['marketing_followup', 'להעלות את הפנטהאוז לקבוצות ולסטטוס', 'תמונות חדשות מהצלם הגיעו, לפרסם בקבוצות השרון ובסטטוס.', pick(sellers, 0), pick(sale, 3), 2, 10, 'low'],
    ['follow_up', 'לתאם חתימה על הסכם תיווך', 'המוכר מעדיף חתימה דיגיטלית, לשלוח לו קישור אחרי השיחה.', pick(sellers, 1), pick(sale, 1), 3, 16, 'high'],
    ['property_search', `למצוא ל${first(pick(renters, 2))} דירת 3 חדרים`, 'תקציב עד 7,500, חייב מעלית וחניה, אזור הוד השרון או רעננה.', pick(renters, 2), undefined, 2, 13, 'medium'],
  ];
  const tasks = taskPlan.map(([action, title, content, lead, listing, days, hour, priority]) => ({
    id: uuid(), user_id: owner, workspace_owner_id: owner, item_type: 'task', status: 'pending', title, content,
    scheduled_for: at(days, hour), metadata: { ...seed, lead_id: lead?.id ?? null, listing_id: listing?.id ?? null, action_type: action, priority },
  }));

  const callPlan: Array<[SeedLead | undefined, SeedListing | undefined, number, number, string]> = [
    [pick(buyers, 0), pick(sale, 1), -1, 11, 'שיחה עם הקונים: אהבו את המיקום, מתלבטים לגבי הקומה. סיכמנו סיור נוסף ביום ראשון ובדיקת אפשרות לחניה נוספת.'],
    [pick(sellers, 0), pick(sale, 0), -1, 15, 'המוכר מוכן לרדת עד 4.1 מיליון אם הכניסה תוך שלושה חודשים. ביקש עדכון שבועי על פניות.'],
    [pick(renters, 0), pick(rent, 0), -2, 10, 'השוכרת מחפשת חוזה לשנתיים עם אופציה, יש לה שני ממליצים. תשלח צילום תלושים עד מחר.'],
    [pick(landlords, 1), pick(rent, 1), -3, 18, 'בעלת הדירה מאשרת חיות מחמד קטנות. מבקשת ערבות בנקאית של שלושה חודשים.'],
  ];
  const notePlan: Array<[SeedLead | undefined, SeedListing | undefined, number, number, string]> = [
    [undefined, pick(sale, 3), -1, 9, 'לתקן את התיאור: מרפסת הגג 80 מ״ר ולא 60. להוסיף תמונה של הנוף בשקיעה.'],
    [pick(buyers, 3), undefined, -2, 13, 'מעדיפים קומה נמוכה בגלל ההורים, לא להציע מעל קומה 4.'],
    [undefined, pick(rent, 2), -2, 17, 'השכנים מלמעלה משפצים עד סוף החודש, לציין בפני המתעניינים.'],
    [pick(sellers, 2), pick(sale, 2), -4, 12, 'יש משכנתא על הנכס, לבקש אישור יתרה לסילוק לפני חתימה.'],
  ];
  const log = (action: 'interaction' | 'note', [lead, listing, days, hour, content]: [SeedLead | undefined, SeedListing | undefined, number, number, string]) => ({
    id: uuid(), user_id: owner, workspace_owner_id: owner, action_type: action, platform: action === 'interaction' ? 'phone' : 'manual',
    thread_key: lead?.id ?? listing?.id ?? owner, content, created_at: at(days, hour), metadata: { ...seed, lead_id: lead?.id ?? null, listing_id: listing?.id ?? null },
  });
  const activity = [...callPlan.map(p => log('interaction', p)), ...notePlan.map(p => log('note', p))];
  return { tours, tasks, activity };
}

/** Personal WhatsApp campaign history. Sent batches go to fictional numbers and are already completed; scheduled ones go only to Yoram. */
export function buildRecordingCampaigns(owner: string, instance: string, activityType: string, leads: SeedLead[], now = new Date()) {
  const at = (days: number, hour: number) => { const d = new Date(now); d.setDate(d.getDate() + days); d.setHours(hour, 0, 0, 0); return d.toISOString(); };
  const fictional = leads.filter(l => l.phone_number && l.phone_number !== RECORDING_REAL_CONTACT.phone);
  const yoram = leads.find(l => l.phone_number === RECORDING_REAL_CONTACT.phone);
  const rows: Record<string, unknown>[] = [];
  const add = (name: string, body: string, kind: 'contact' | 'group', targets: Array<{ ref: string; label: string }>, status: 'completed' | 'pending', when: string) => {
    const batch = uuid();
    targets.forEach((t, i) => rows.push({
      id: uuid(), workspace_owner_id: owner, created_by: owner, activity_type: activityType, wa_instance_id: instance, target_ref: t.ref, target_label: t.label,
      status, scheduled_for: when, completed_at: status === 'completed' ? new Date(Date.parse(when) + i * 90_000).toISOString() : null, created_at: when,
      payload: { wa_batch: batch, wa_kind: kind, campaign_name: name, body, recording_seed: true },
    }));
  };
  const contacts = (from: number, count: number) => fictional.slice(from, from + count).map(l => ({ ref: `${l.phone_number}@c.us`, label: l.full_name ?? '' }));
  add('דירת 5 חדרים עם נוף לים בנתניה', 'היי, נכנסה לבלעדיות דירת 5 חדרים בקומה 11 עם נוף פתוח לים ומרפסת 16 מ״ר. 3,650,000 ₪. רוצים לקבוע ביקור השבוע?', 'contact', contacts(0, 6), 'completed', at(-3, 10));
  add('פרסום בקבוצות השרון', 'קוטג׳ 5 חדרים ברעננה עם גינה פרטית וחניה כפולה. 4,250,000 ₪. לפרטים ולתיאום ביקור בפרטי.', 'group', [
    { ref: '120363041122334455@g.us', label: 'נדל״ן השרון' }, { ref: '120363041122334466@g.us', label: 'דירות למכירה ברעננה וכפר סבא' }, { ref: '120363041122334477@g.us', label: 'משקיעי נדל״ן במרכז' },
  ], 'completed', at(-1, 9));
  add('דירות להשכרה החודש', 'היי, יש לי כרגע שתי דירות מעולות להשכרה בהוד השרון ובפתח תקווה, כניסה מיידית. לשלוח פרטים?', 'contact', contacts(6, 5), 'completed', at(0, 8));
  if (yoram?.phone_number) {
    add('פנטהאוז חדש בהרצליה', 'היי יורם, נכנס פנטהאוז 4 חדרים בהרצליה עם מרפסת גג של 80 מ״ר. רוצה לראות תמונות?', 'contact', [{ ref: `${yoram.phone_number}@c.us`, label: yoram.full_name ?? 'יורם וקנין' }], 'pending', at(2, 10));
    add('עדכון שבועי על נכסים חדשים', 'היי יורם, אלה הנכסים החדשים של השבוע בשרון. מה מעניין אותך?', 'contact', [{ ref: `${yoram.phone_number}@c.us`, label: yoram.full_name ?? 'יורם וקנין' }], 'pending', at(5, 11));
  }
  return rows;
}

/**
 * Dashboard content for the recording account: real looking WhatsApp chats, two listings Rita spotted in chats
 * and waits for approval, lead to property matches and open market alerts. Yoram (the real number) is left out.
 */
export function buildRecordingDashboard(owner: string, leads: SeedLead[], listings: SeedListing[], now = new Date()) {
  const at = (minutesAgo: number) => new Date(now.getTime() - minutesAgo * 60000).toISOString();
  const fictional = leads.filter(lead => lead.phone_number !== RECORDING_REAL_CONTACT.phone);
  const kind = (lead: SeedLead) => String(lead.preferences?.lead_kind ?? '');
  const first = (name: string | null) => (name ?? '').split(' ')[0] ?? '';
  const threads: Array<[string, string, string]> = [
    ['שלום, ראיתי את הדירה ברעננה, היא עדיין זמינה?', 'כן, עדיין זמינה. רוצה לתאם ביקור השבוע?', 'מעולה, יום רביעי אחרי חמש מתאים לי'],
    ['אפשר לקבל את התשריט של הדירה?', 'שלחתי לך עכשיו את התשריט ואת נסח הטאבו.', 'תודה, נראה טוב. מה הגמישות במחיר?'],
    ['אנחנו מחפשים 4 חדרים עם מרפסת, יש משהו חדש?', 'נכנסה היום דירה מתאימה בהרצליה, שולחת לך קישור.', 'נשמע מעולה, אשמח לראות אותה'],
    ['הדירה שלי מתפנה בחודש הבא, אפשר להתחיל לפרסם?', 'בהחלט. אצלם אותה ביום שני ואעלה מודעה.', 'סגור, תודה רבה'],
    ['יש חניה בבניין?', 'כן, חניה מקורה בטאבו ומחסן צמוד.', 'מעולה, אני רוצה לבוא לראות'],
    ['מה המחיר הסופי בשכירות?', 'המחיר 9,500 ₪ כולל ועד בית, כניסה גמישה.', 'מתאים לנו, אפשר לקבוע סיור?'],
  ];
  const chatLeads = fictional.slice(0, threads.length);
  const messages = chatLeads.flatMap((lead, i) => threads[i]!.map((content, j) => ({
    id: uuid(), lead_id: lead.id, content, channel: 'whatsapp', platform: 'whatsapp',
    direction: j === 1 ? 'outbound' : 'inbound', sender_type: j === 1 ? (i % 2 ? 'ai' : 'broker') : 'lead',
    created_at: at(i * 190 + (2 - j) * 7 + 12), metadata: { recording_seed: true },
  })));
  const sellers = fictional.filter(lead => kind(lead) === 'seller' || kind(lead) === 'landlord');
  const pendingListings = [
    { title: 'דירת 3 חדרים ברחוב ויצמן, כפר סבא', city: 'כפר סבא', address: 'רחוב ויצמן 41', deal: 'sale', price: 2350000, rooms: 3, sqm: 78, floor: 2, note: 'הלקוח ציין בשיחה שהוא רוצה למכור עד סוף הרבעון.' },
    { title: 'דירת גן 4 חדרים להשכרה ברעננה', city: 'רעננה', address: 'רחוב אחוזה 112', deal: 'rent', price: 8200, rooms: 4, sqm: 105, floor: 0, note: 'הלקוחה שלחה תמונות של הגינה וביקשה הערכת שכירות.' },
  ].map((p, i) => ({
    id: uuid(), user_id: owner, owner_id: owner, workspace_owner_id: owner, slug: `rec-pending-${owner.slice(0, 8)}-${i + 1}`,
    property_title: p.title, description: p.note, city: p.city, address: p.address, deal_type: p.deal, asking_price: p.price,
    rooms: p.rooms, sqm: p.sqm, floor: p.floor, parking: true, elevator: i === 0, status: 'pending', is_published: false, source: 'whatsapp',
    extracted_from_lead_id: sellers[i]?.id ?? null, extraction_metadata: { recording_seed: true, from: 'whatsapp_chat' }, created_at: at(60 * (i + 3)),
  }));
  const seekers = fictional.filter(lead => kind(lead) === 'buyer' || kind(lead) === 'renter');
  const matches = seekers.slice(0, 4).flatMap((lead, i) => {
    const deal = kind(lead) === 'renter' ? 'rent' : 'sale';
    const listing = listings.filter(l => l.deal_type === deal)[i % 2];
    return listing ? [{ id: uuid(), broker_id: owner, lead_id: lead.id, listing_id: listing.id, match_score: [94, 88, 82, 77][i], match_reasons: [['עיר', 'תקציב', 'מספר חדרים'], ['שכונה', 'מרפסת', 'תקציב'], ['חניה', 'מספר חדרים'], ['עיר', 'כניסה גמישה']][i], status: 'new', created_at: at(i < 2 ? 40 + i * 30 : 60 * 24 * (i + 1)) }] : [];
  });
  const alertText: Array<[string, string, string]> = [
    ['price', 'אם תורידו 50 אלף אנחנו סוגרים היום', 'high'],
    ['meeting', `${first(chatLeads[2]?.full_name ?? null) || 'הלקוח'} מבקש לראות את הדירה מחר בבוקר`, 'medium'],
    ['human', 'אני רוצה לדבר עם המתווך עצמו לפני שאני מתקדם', 'medium'],
  ];
  const alerts = alertText.map(([category, message, severity], i) => ({
    id: uuid(), user_id: owner, lead_id: chatLeads[i]?.id ?? null, lead_message: message, channel: 'whatsapp', trigger_category: category,
    severity, status: 'open', notified_agent: true, metadata: { recording_seed: true }, created_at: at(25 + i * 55),
  }));
  // Brokers only mode shows matches as buyer searches: finished jobs with the workspace's own listings as results.
  const buyerSearchJobs = seekers.slice(0, 4).map((lead, i) => {
    const deal = kind(lead) === 'renter' ? 'rent' : 'sale';
    const found = listings.filter(l => l.deal_type === deal).slice(0, 3 - (i % 2));
    return {
      id: uuid(), workspace_owner_id: owner, lead_id: lead.id, buyer_name: lead.full_name ?? '', status: 'completed', step: 'הושלם',
      criteria: { deal_type: deal, city: found[0]?.city ?? null, recording_seed: true }, scanned_count: 180 + i * 37, matched_count: found.length, sources: ['internal'],
      matches: found.map(l => ({ id: l.id, source: 'manual', title: l.property_title ?? '', address: l.address ?? '', city: l.city ?? '', neighborhood: '', price: null, rooms: null, sqm: null, property_type: 'דירה', deal_type: deal, photos: [], url: null, attributes: {}, description: '', last_seen_at: at(30), match_reasons: ['עיר', 'סוג עסקה'] })),
      created_at: at(60 * (i + 1)), updated_at: at(60 * (i + 1)),
    };
  });
  return { messages, pendingListings, matches, alerts, buyerSearchJobs };
}
