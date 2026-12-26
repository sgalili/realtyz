import type { DemoType } from '@/pages/demo/demoData';
import { DEMO_TYPES } from '@/pages/demo/demoData';
import { buildRecordingDashboard } from './demoRecordingSeed';
// Square app logo: the office logo slot shows the square TORAFF mark, never the wide wordmark.
const logo = '/icon-512.png';
const DEMO_WALLET_CREDITS = 485;
import type { PlatformMode } from '@/hooks/usePlatformMode';
import { demoPersona } from './brokerDemoPolicy';
import { demoPropertyPhotos } from './demoPropertyPhotos';
import { demoPersonas, demoContactIdentities } from './demoIdentities';
import { demoPropertySnapshots } from './demoPropertySnapshots';

export type DemoRow = Record<string, any>;
export const demoRoles: Record<DemoType, string[]> = {
  broker: ['agent', 'affiliate'], developer: ['developer', 'affiliate'], marketing: ['marketing_company'],
  owner: ['property_owner', 'affiliate'], buyer: ['property_seeker', 'affiliate'], affiliate: ['affiliate'],
};
export const demoId = (index: number) => `00000000-0000-4000-8000-${String(index).padStart(12, '0')}`;
export const demoOwner = (role: DemoType) => demoId(DEMO_TYPES.findIndex(t => t.id === role) + 1);

/** Isolated identities/activity and static public property facts; no runtime tenant reads. */
export function createPublicWorkspaceData(requestedRole: DemoType, platformMode: PlatformMode = 'full_marketplace') {
  const role = demoPersona(requestedRole, platformMode);
  const owner = demoOwner(role);
  const now = new Date().toISOString();
  const future = (hours: number) => new Date(Date.now() + hours * 3600000).toISOString();
  const persona = demoPersonas[role];
  const name = persona.name;
  const avatar = persona.avatar;
  const mediaOrigin = typeof window === 'undefined' ? '' : window.location.origin;
  const user = { id: owner, aud: 'authenticated', role: 'authenticated', email: 'demo@example.invalid', created_at: now, app_metadata: {}, user_metadata: { full_name: name } };
  const workspaces = DEMO_TYPES.map(t => ({ workspace_owner_id: demoOwner(t.id), user_id: owner, role: 'owner', account_type: t.id === 'broker' ? 'broker' : t.id === 'marketing' ? 'marketing_company' : t.id, workspace_name: demoPersonas[t.id].office || demoPersonas[t.id].name, workspace_logo_url: logo, owner_full_name: demoPersonas[t.id].name, owner_email: null, owner_phone: demoPersonas[t.id].phone, owner_avatar_url: demoPersonas[t.id].avatar, is_self: t.id === role, is_office: !!demoPersonas[t.id].office, last_accessed_at: now }));
  const profile = { id: owner, full_name: name, email: user.email, phone: persona.phone, gender: persona.gender, avatar_url: avatar, city: 'הרצליה', professional_role: role === 'broker' ? 'broker' : role, user_type: role === 'broker' ? 'broker' : role, broker_license_number: role === 'broker' ? '123456' : null, license_verified: role === 'broker', license_verified_at: role === 'broker' ? now : null, active_workspace_owner_id: owner, signup_completed_at: now, terms_accepted_at: now, partner_terms_accepted_at: now, ai_disclosure_accepted_at: now, marketing_consent: false, bio: 'פרופיל מומצא להדגמת סביבת העבודה', office_name: persona.office, created_at: now };
  const listings = demoPropertySnapshots.map((snapshot, i) => ({
    id: demoId(100 + i), workspace_owner_id: owner, user_id: owner, owner_id: owner, slug: `demo-property-${i}`,
    city: snapshot.city, neighborhood: '', street: snapshot.address, street_number: null, address: snapshot.address,
    property_title: `${snapshot.features.property_type} ${snapshot.rooms} חדרים ב${snapshot.city}`, title: `${snapshot.features.property_type} ${snapshot.rooms} חדרים ב${snapshot.city}`,
    description: snapshot.description, property_type: snapshot.features.property_type, deal_type: snapshot.deal_type,
    asking_price: snapshot.price, rooms: snapshot.rooms, area_sqm: snapshot.sqm, size_sqm: snapshot.sqm, sqm: snapshot.sqm,
    floor: snapshot.floor, total_floors: snapshot.features.total_floors, status: 'live', is_public: true, published: true, is_published: true,
    is_affiliate_enabled: true, enable_form_submission: true, enable_whatsapp_submission: true, enable_call_submission: true, enable_closing_reward: true,
    lead_form_price: 25, lead_whatsapp_price: 60, lead_call_price: 120, closing_fee: 0.5, closing_fee_unit: 'percent', closing_reward: 9800 + i * 500,
    has_closing_reward: true, publisher_name: name, publisher_type: role === 'developer' ? 'developer' : 'broker', publisher_logo: logo,
    publisher_logo_url: logo, publisher_avatar_url: avatar, photos: snapshot.photos.map(url => `${mediaOrigin}${url}`), images: snapshot.photos.map(url => `${mediaOrigin}${url}`), source: 'manual',
    features: snapshot.features, created_at: now, updated_at: now,
  }));
  const leads = demoContactIdentities.map((contact, i) => {
    const kind = contact.kind;
    const deal = kind === 'buyer' || kind === 'seller' ? 'sale' : 'rent';
    // Sellers and landlords own the matching demo property; buyers and renters are matched to one.
    const own = listings.filter(l => l.deal_type === deal);
    // One property per owner: the n-th seller owns the n-th sale property (5 sellers, 5 sale; 3 landlords, 3 rent).
    const rank = demoContactIdentities.slice(0, i).filter(c => c.kind === kind).length;
    const linked = own[rank % Math.max(1, own.length)] ?? listings[0];
    const daysAgo = (d: number) => new Date(Date.now() - d * 86400000).toISOString();
    return {
      id: demoId(200 + i), user_id: owner, workspace_owner_id: owner, full_name: contact.name, lead_name: contact.name, gender: contact.gender,
      phone: contact.phone, phone_number: contact.phone, email: contact.email, city: contact.city, neighborhood: contact.neighborhood,
      address: kind === 'seller' || kind === 'landlord' ? `${linked.address}, ${linked.city}` : null, operating_area: contact.city,
      avatar_url: contact.avatar, profile_picture_url: contact.avatar, birth_date: `19${70 + (i * 3) % 25}-0${1 + (i % 9)}-1${i % 9}`,
      status: ['new', 'qualified', 'contacted'][i % 3], lead_stage: ['new', 'tour', 'negotiation', 'closed'][i % 4], lifecycle_stage: ['lead', 'active', 'active', 'client'][i % 4],
      lead_category: kind, deal_type: deal, lead_kind: kind, interest_tag: deal, notes: contact.notes,
      source: ['whatsapp', 'facebook', 'yad2', 'referral', 'website'][i % 5], engagement_score: 62 + (i * 7) % 35, priority_score: 55 + (i * 9) % 40, sentiment: 'positive',
      preferences: { lead_kind: kind, rooms: contact.rooms, budget: contact.budget, budget_max: Number(contact.budget.replace(/[^0-9]/g, '').slice(-7)) || null, sqm: Math.round(contact.rooms * 24), notes: contact.notes, areas: [contact.city] },
      listing_id: linked.id, linked_listing_id: linked.id, assigned_to: owner, commission_amount: deal === 'sale' ? 30000 + i * 2500 : 6000 + i * 300,
      rita_mode: ['auto', 'semi', 'auto', 'alert'][i % 4], ai_autopilot: i % 4 !== 3, is_bookmarked: i % 5 === 0,
      created_at: daysAgo(30 - i), updated_at: daysAgo(i % 4), last_contacted_at: daysAgo(i % 5), received_at: daysAgo(30 - i),
    };
  });
  // Each property has its owner (seller or landlord); buyers and renters are linked to the property they asked about.
  for (const lead of leads) {
    const listing = listings.find(l => l.id === lead.linked_listing_id) as DemoRow | undefined;
    if (listing && (lead.lead_kind === 'seller' || lead.lead_kind === 'landlord') && !listing.extracted_from_lead_id) listing.extracted_from_lead_id = lead.id;
  }
  const leadListings = leads.map((lead, i) => ({ id: demoId(1700 + i), lead_id: lead.id, listing_id: lead.linked_listing_id, workspace_owner_id: owner, relation: lead.lead_kind === 'seller' || lead.lead_kind === 'landlord' ? 'owner' : 'interested', created_at: now }));
  const messages = leads.flatMap((lead, i) => [
    { id: demoId(300 + i * 2), workspace_owner_id: owner, user_id: owner, lead_id: lead.id, channel: 'whatsapp', platform: 'whatsapp', sender_type: 'lead', content: { buyer: `שלום, אנחנו מחפשים דירת ${lead.preferences.rooms} חדרים ב${lead.city}. אפשר לקבל פרטים?`, renter: `היי, מחפש להשכרה ${lead.preferences.rooms} חדרים ב${lead.city}. יש משהו פנוי?`, seller: `שלום, אני שוקל למכור את הנכס ב${lead.address}. אפשר הערכת שווי?`, landlord: `היי, הדירה שלי ב${lead.address} מתפנה. תוכל למצוא שוכרים?` }[lead.lead_kind], created_at: now, is_read: false, status: 'received' },
    { id: demoId(301 + i * 2), workspace_owner_id: owner, user_id: owner, lead_id: lead.id, channel: 'whatsapp', platform: 'whatsapp', sender_type: 'ai', content: lead.lead_kind === 'buyer' || lead.lead_kind === 'renter' ? 'אני ריטה. מצאתי כמה התאמות, שולחת לך עכשיו. מתי נוח לתאם סיור?' : 'אני ריטה. בשמחה, אשלח פרטים ואתאם שיחה קצרה עם המתווך.', created_at: now, is_read: true, status: 'sent' },
  ]);
  const developers = [0, 1].map(i => ({ id: demoId(400 + i), workspace_owner_id: owner, owner_user_id: owner, name: ['הגנים מגורים', 'פסגות בנייה'][i], company_name: ['הגנים מגורים', 'פסגות בנייה'][i], logo_url: logo, city: 'הרצליה', created_at: now, project_count: 2, unit_count: 8 }));
  const projects = developers.flatMap((d, i) => [0, 1].map(j => ({ id: demoId(410 + i * 2 + j), developer_id: d.id, developer_name: d.name, workspace_owner_id: owner, owner_user_id: owner, title: `פרויקט הגנים ${i * 2 + j + 1}`, name: `פרויקט הגנים ${i * 2 + j + 1}`, city: listings[i + j].city, address: 'רחוב הגנים', description: 'פרויקט מגורים מומצא להדגמה', status: 'draft', is_public: false, photos: [], images: [], apartment_count: 4, created_at: now, apartments: [0, 1, 2, 3].map(k => ({ id: demoId(500 + i * 8 + j * 4 + k), source_unit_id: `demo-unit-${i}-${j}-${k}`, rooms: 3 + k % 3, floor: k + 1, area_sqm: 90 + k * 10, asking_price: 2200000 + k * 180000, price: 2200000 + k * 180000, photos: [], features: { parking: true, elevator: true, balcony: true } })) })));
  const tasks = leads.slice(0, 4).map((lead, i) => ({ id: demoId(600 + i), user_id: owner, workspace_owner_id: owner, lead_id: lead.id, listing_id: listings[i].id, title: ['תיאום ביקור בנכס', 'חזרה לפנייה חדשה', 'בדיקת טיוטת נכס', 'הכנת פרטי עסקה'][i], type: 'task', item_type: 'task', status: 'pending', scheduled_at: future(i + 1), due_at: future(i + 1), start_at: future(i + 1), scheduled_for: future(i + 1), metadata: { title: 'חזרה ללקוח אחרי הסיור', lead_name: lead.full_name }, created_at: now }));
  const campaigns = [0, 1, 2, 3, 4].map(i => ({ id: demoId(700 + i), user_id: owner, workspace_owner_id: owner, name: `שיווק נכס ב${listings[i].address}`, title: `שיווק נכס ב${listings[i].address}`, content: listings[i].description, channel: 'facebook', platform: 'facebook', status: i === 0 ? 'running' : 'completed', total_targets: 12, total_sent: 12, sent_count: 12, total_clicks: 120 + i * 30, created_at: now, scheduled_at: now }));
  const ledger: DemoRow[] = [25, 60, 120, 9800, 200].map((amount, i) => ({ id: demoId(800 + i), user_id: owner, workspace_owner_id: owner, amount_ils: amount, amount, type: 'reward', note: ['תגמול על השארת פרטים', 'תגמול על פנייה בוואטסאפ', 'תגמול על שיחה', 'תגמול על סגירת עסקה', 'תגמול שותף'][i], description: 'פעילות מדומה', created_at: now }));
  const groups = [0, 1, 2].map(i => ({ id: demoId(900 + i), workspace_owner_id: owner, user_id: owner, name: ['נדל״ן השרון', 'שותפים במרכז', 'שיווק פרויקטים'][i], title: 'מתווכי השרון', member_count: 86 + i * 27, members_count: 86 + i * 27, is_member: true, is_active: true, joined_at: now, created_at: now }));
  const tables: Record<string, DemoRow[]> = {
    profiles: [profile], listings, leads, lead_listings: leadListings, messages, developers, developer_projects: projects, scheduled_items: tasks, meetings: tasks.slice(0, 2).map(t => ({ ...t, status: 'scheduled', meeting_type: 'tour', scheduled_for: t.scheduled_at, starts_at: t.scheduled_at })), campaigns, campaign_logs: campaigns.map((c, i) => ({ ...c, campaign_id: c.id, listing_id: listings[i].id, action: 'publish', target_name: 'קבוצת נדל״ן השרון', response_data: { likes: 34 + i, views: 620 + i * 100, comments: 2, shares: 5 } })), credit_transactions: ledger,
    onboarding_state: [{ user_id: owner, completed_at: now }], ai_drawer_history: [{ id: demoId(1000), user_id: owner, workspace_owner_id: owner, role: 'assistant', content: 'אני ריטה. אפשר לבדוק התאמת נכסים, להכין פוסט ולסנן פניות בהדגמה.', created_at: now }], chat_history: [], notifications: [{ id: demoId(1001), user_id: owner, workspace_owner_id: owner, title: 'פנייה חדשה מקונה', message: 'ריטה מצאה התאמה לנכס', is_read: false, created_at: now }], community_groups: groups, community_members: groups, community_messages: messages.slice(0, 4).map((m, i) => ({ ...m, community_id: groups[0].id, sender_id: owner, sender_name: i % 2 ? 'ריטה' : 'נועה לוי', body: m.content })), social_connections: ['facebook', 'whatsapp_official', 'email'].map((platform, i) => ({ id: demoId(1100 + i), user_id: owner, workspace_owner_id: owner, platform, is_connected: true, display_name: ({ facebook: 'יואב כהן נדל״ן', whatsapp_official: 'וואטסאפ עסקי', email: 'דואר המשרד' } as Record<string, string>)[platform] ?? platform, created_at: now })), interaction_activity_log: tasks.map(t => ({ ...t, action_type: 'tour_scheduled', description: t.title })), campaign_activity_queue: [], white_label_settings: [{ workspace_owner_id: owner, user_id: owner, office_name: persona.office, agency_name: persona.office, logo_url: logo, logo_square_url: logo, rita_name: 'ריטה' }], listing_favorites: listings.slice(0, 2).map(l => ({ user_id: owner, listing_id: l.id, created_at: now })), payment_methods: [],
  };
  profile.created_at = user.created_at = new Date(Date.now() - 30 * 86400000).toISOString();
  // The demo is a full active account: no trial countdown anywhere.
  Object.assign(profile, { plan_status: 'active', trial_start_date: null, trial_end_date: null, wallet_balance_agorot: 31000, public_bio: profile.bio, partner_terms_version: 'affiliate-marketing-2026-09' });
  leads.forEach(lead => Object.assign(lead, { lead_category: lead.lead_kind, is_demo: false, ai_autopilot: true, profile_picture_url: lead.avatar_url, last_interaction_at: now }));
  // Believable chat list: conversations spread from moments ago to last week, each reply a few minutes after the question,
  // and Rita's replies mostly read (blue ticks), some only delivered (grey), like a real WhatsApp list.
  const CHAT_AGE_MINUTES = [0.2, 3, 7, 80, 135, 210, 320, 480, 1500, 1620, 1800, 2900, 3100, 4400, 4700, 7300, 8800, 10100];
  messages.forEach((message, i) => {
    const conversation = Math.floor(i / 2), outbound = i % 2 === 1;
    const minutes = (CHAT_AGE_MINUTES[conversation] ?? 10100 + conversation * 600) + (outbound ? 0 : 2);
    Object.assign(message, { direction: outbound ? 'outbound' : 'inbound', created_at: new Date(Date.now() - minutes * 60000).toISOString(), ...(outbound ? { metadata: { status: conversation % 3 === 1 ? 'delivered' : 'read' } } : {}) });
  });
  tables.platform_settings = [{ user_id: owner, workspace_owner_id: owner, enable_ai_autopilot: true, ai_paused: false }];
  // The usage price list (demo values), so the wallet's price list is never empty in the demo.
  tables.action_pricing = ([
    ['social_post', 'יצירה ופרסום פוסט Facebook בקבוצה', 'פוסט', 25], ['instagram_post', 'יצירת פוסט Instagram', 'פוסט', 25],
    ['whatsapp_marketing', 'הודעת וואטסאפ שיווקית', 'חלון הודעות', 35], ['sms', 'הודעת SMS', 'הודעה', 10], ['email', 'הודעת אימייל', 'הודעה', 2],
    ['ai_heavy', 'ניתוח נכס חכם ב-AI', 'ניתוח', 50], ['rita_chat', 'שיחה עם ריטה', 'שיחה', 25], ['ai_call_minute', 'שיחת טלפון עם ריטה', 'דקה', 150], ['ai_voice_app_minute', 'שיחה קולית עם ריטה באפליקציה', 'דקה', 50], ['ivr_minute', 'הודעה קולית מוקלטת', 'דקה', 40],
  ] as const).map(([action_key, label_he, unit_he, price_agorot], sort_order) => ({ id: action_key, action_key, label_he, unit_he, price_agorot, sort_order }));
  tables.rotating_messages = ['ריטה מסננת פניות בזמן שאתם מתמקדים בלקוחות', 'הנכסים, השיחות והמשימות במקום אחד', 'נרשמים ומתחילים לנהל את המשרד עם ריטה'].map((message_text,i) => ({ id: demoId(1500+i), role_key: 'guest', message_text, action_path: '/auth', sort_order: i, is_active: true }));
  // "נכסים שמצאתי": Yad2 ads of other offices that Rita found for this broker's buyers and renters. Not published, owned by no client.
  ([
    ['דירה', 4, 'כפר סבא', 'רחוב הבנים', 'sale', 2650000, 102, 3],
    ['דירת גן', 5, 'רעננה', 'רחוב אחוזה', 'sale', 3890000, 135, 0],
    ['פנטהאוז', 5, 'הרצליה', 'רחוב סוקולוב', 'sale', 4750000, 160, 9],
    ['דירה', 3, 'הוד השרון', 'רחוב הגפן', 'rent', 6400, 78, 2],
    ['דירה', 4, 'נתניה', 'רחוב ויצמן', 'rent', 7200, 98, 6],
    ['קוטג׳', 6, 'רמת השרון', 'רחוב הנרקיסים', 'sale', 6900000, 210, 0],
  ] as const).forEach(([type, rooms, city, address, deal, price, sqm, floor], i) => {
    const photos = demoPropertyPhotos(i + 3);
    const title = `${type} ${rooms} חדרים ${deal === 'rent' ? 'להשכרה' : 'למכירה'} ב${city}`;
    listings.push({ ...listings[0]!, extracted_from_lead_id: null, id: demoId(160 + i), slug: `demo-found-${i + 1}`, city, street: address, address, property_title: title, title,
      description: 'מודעה שריטה מצאה ביד2 ומתאימה לקונים ולשוכרים שלך.', property_type: type, deal_type: deal, asking_price: price, rooms,
      area_sqm: sqm, size_sqm: sqm, sqm, floor, is_public: false, published: false, is_published: false, source: 'yad2',
      photos, images: photos, features: { property_type: type, elevator: floor > 0, parking: true, balcony: true },
      created_at: new Date(Date.now() - (i + 1) * 3600_000).toISOString() } as unknown as typeof listings[number]);
  });
  listings.forEach((listing,i) => Object.assign(listing, { media_photos: listing.photos, image_url: listing.photos[0] }));
  tables.campaign_logs.forEach((post,i) => Object.assign(post, { media_urls: listings[i]?.photos ?? demoPropertyPhotos(i), target_count: 12, published_count: 12, total_targets: 12, total_sent: 12 }));
  tables.campaign_logs.forEach((post, i) => Object.assign(post, { campaign_name: post.name, message_body: `${listings[i].property_type} ${listings[i].rooms} חדרים ברחוב ${listings[i].address}, ${listings[i].city}. הפרסום והפעילות הם להדגמה בלבד. ריטה מסננת פניות ומתאמת ביקורים.`, status: 'published', is_archived: false, sent_at: now, media_urls: listings[i]?.photos ?? demoPropertyPhotos(i), group_ids: [demoId(900)], like_count: 34 + i * 5, comment_count: 2, share_count: 5 + i, view_count: 620 + i * 160, provider_response: { listing_id: listings[i].id, simulated: true, group_results: [{ group_id: demoId(900), ok: true, state: 'published' }], comments: [{ id: `demo-comment-${i}`, from: { name: 'נועה לוי' }, message: 'אפשר לקבל פרטים נוספים?' }] } }));
  const demoThreads = [
    ['מאיה לוי', 'מה המחיר הסופי? יש גמישות?', 'היי מאיה, המחיר המבוקש מופיע בפוסט ויש מקום לשיחה עם הבעלים. אשמח לשלוח לך פרטים מלאים בהודעה פרטית.'],
    ['יוסי כהן', 'יש חניה ומרפסת?', 'היי יוסי, כן. בנכס יש חניה צמודה ומרפסת שמש. רוצה שאשלח תמונות נוספות?'],
    ['רונית אברהם', 'הנכס עדיין זמין?', 'היי רונית, הנכס זמין כרגע. אפשר לתאם ביקור כבר השבוע.'],
    ['דניאל מזרחי', 'אפשר לקבוע סיור ביום חמישי?', 'בשמחה דניאל. שלחתי לך הודעה פרטית עם שעות פנויות ליום חמישי.'],
  ];
  tables.campaign_logs.forEach((post, i) => { const postId = `demo-post-${i}`; post.provider_message_id = postId; Object.assign(post.provider_response as Record<string, unknown>, { postIds: [postId] }); post.comment_count = 3 + (i % 2); });
  tables.engagement_events = tables.campaign_logs.flatMap((post, i) => demoThreads.slice(0, 3 + (i % 2)).map(([name, text, reply], j) => ({ id: `demo-eng-${i}-${j}`, user_id: owner, workspace_owner_id: owner, platform: 'facebook', sender_handle: name, inbound_text: text, ai_reply_text: reply, status: 'replied', sentiment: 'positive', external_id: `demo-c-${i}-${j}`, external_post_id: `demo-post-${i}`, metadata: { from_name: name, simulated: true }, created_at: new Date(Date.now() - (5 - j) * 600000).toISOString(), is_archived: false })));
  // Each demo post went out to many groups (at most 100 a day), with its own count.
  const DEMO_GROUP_COUNTS = [78, 100, 42, 64, 91, 55, 87, 70];
  const groupNames = ['נדל״ן השרון', 'דירות למכירה במרכז', 'דירות להשכרה כפר סבא', 'נדל״ן רעננה', 'דירות בנתניה', 'משקיעי נדל״ן', 'נדל״ן הוד השרון', 'דירות יוקרה במרכז'];
  tables.campaign_activity_queue = tables.campaign_logs.flatMap((post, p) => Array.from({ length: DEMO_GROUP_COUNTS[p % DEMO_GROUP_COUNTS.length]! }, (_, i) => ({ id: `${post.id}:job:${i}`, user_id: owner, workspace_owner_id: owner, status: 'completed', publication_status: 'published', last_error: null, scheduled_for: now, 'payload->>campaign_log_id': post.id, payload: { campaign_log_id: post.id }, group_url: `https://facebook.com/groups/demo-${i}`, group_name: `${groupNames[i % groupNames.length]} ${Math.floor(i / groupNames.length) + 1}` })));
  // The newest posts went out today, the next ones yesterday, so the list reads like a live account.
  const DEMO_POST_AGES_MIN = [25, 140, 290, 60 * 26, 60 * 29, 60 * 50, 60 * 75, 60 * 99];
  tables.campaign_logs.forEach((post, p) => { if (p >= DEMO_POST_AGES_MIN.length) return; const at = new Date(Date.now() - DEMO_POST_AGES_MIN[p]! * 60000).toISOString(); Object.assign(post, { created_at: at, sent_at: at, scheduled_at: at, published_at: at }); });
  // Every demo property carries 3 to 8 campaigns across the channels, the same ones its toolbar, its campaigns list and its activity show.
  const moreChannels = [['instagram', 'אינסטגרם'], ['whatsapp', 'הוואטסאפ של ריטה'], ['whatsapp_personal', 'הוואטסאפ האישי'], ['ivr', 'הודעה מוקלטת'], ['ai_call', 'שיחת טלפון של ריטה'], ['facebook', 'פייסבוק'], ['email', 'דואר אלקטרוני'], ['sms', 'מסרונים'], ['instagram', 'אינסטגרם'], ['whatsapp', 'הוואטסאפ של ריטה']] as const;
  listings.slice(0, 8).forEach((listing, i) => {
    const total = 3 + ((i * 5 + 2) % 6);
    const extra = total - (i < 5 ? 1 : 0);
    for (let k = 0; k < extra; k++) {
      const [channel, label] = moreChannels[(i + k) % moreChannels.length]!;
      const at = new Date(Date.now() - (k + 1) * (2 + i) * 86400000).toISOString();
      const audience = channel === 'instagram' || channel === 'facebook' ? 0 : 18 + ((i * 7 + k * 3) % 40);
      const scheduled = k === 0 && i % 3 === 1;
      // A scheduled campaign is set for a coming day, never a date in the past.
      const when = scheduled ? new Date(new Date(Date.now() + (i + 1) * 86400000).setHours(10, 30, 0, 0)).toISOString() : at;
      // Each channel carries its own message and counters, never a social post look.
      const place = `${listing.property_type} ${listing.rooms} חדרים ב${listing.address}, ${listing.city}`;
      const body = channel === 'ivr' ? `הודעה מוקלטת: שלום, כאן יואב כהן מ־TORAFF נדל״ן. נכנסה ${place}. להשארת פרטים הקישו 1, להסרה הקישו 9.`
        : channel === 'ai_call' ? `שיחת ריטה: ריטה מתקשרת לקונים מתאימים, מציגה את ה${place} ומתאמת סיור למי שמתעניין.`
        : channel === 'email' ? `נושא: ${place}\nשלום [שם_פרטי], מצרף פרטים ותמונות של נכס חדש שמתאים לחיפוש שלך. אשמח לתאם סיור.`
        : channel === 'sms' ? `היי [שם_פרטי], נכנסה ${place}. לפרטים ותמונות השיבו כן. להסרה השיבו הסר.`
        : channel.startsWith('whatsapp') ? `היי [שם_פרטי], נכנסה ${place} שמתאימה למה שחיפשת. רוצה שאשלח תמונות ונקבע סיור?`
        : `${place}. הפרסום להדגמה בלבד.`;
      const reached = scheduled ? 0 : Math.round(audience * (channel === 'ivr' || channel === 'ai_call' ? 0.62 : 0.94));
      const replies = scheduled ? 0 : Math.max(1, Math.round(audience * (channel === 'ai_call' ? 0.18 : 0.11)));
      tables.campaign_logs.push({ id: demoId(2000 + i * 10 + k), user_id: owner, workspace_owner_id: owner, campaign_id: demoId(2000 + i * 10 + k), listing_id: listing.id,
        name: `${label}: ${listing.address}`, campaign_name: `${label}: ${listing.address}`, title: `${label}: ${listing.address}`, channel, platform: channel, action: 'publish',
        status: scheduled ? 'scheduled' : 'published', is_archived: false, created_at: at, sent_at: scheduled ? null : at, published_at: scheduled ? null : at, scheduled_at: when, scheduled_for: when, answered_count: reached, delivered_count: reached, reply_count: replies,
        message_body: body, media_urls: listing.photos,
        total_targets: audience, total_sent: scheduled ? 0 : audience, sent_count: scheduled ? 0 : audience, target_count: audience, published_count: scheduled ? 0 : audience,
        view_count: 180 + i * 40 + k * 25, like_count: 12 + i + k, comment_count: k % 3, share_count: 1 + (k % 4), total_clicks: 30 + i * 6 + k * 4, group_ids: [],
        provider_message_id: null, provider_response: { listing_id: listing.id, simulated: true }, response_data: { views: 180 + i * 40 }, failure_reason: null });
    }
  });
  // The newest Instagram posts went out today and yesterday too, like the Facebook ones.
  const IG_AGES_MIN = [70, 60 * 27, 60 * 52];
  tables.campaign_logs.filter(post => post.channel === 'instagram' && post.status !== 'scheduled')
    .sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)))
    .slice(0, IG_AGES_MIN.length).forEach((post, i) => { const at = new Date(Date.now() - IG_AGES_MIN[i]! * 60000).toISOString(); Object.assign(post, { created_at: at, sent_at: at, published_at: at, scheduled_at: at, scheduled_for: at }); });
  // Instagram posts carry real looking comment threads too: three people ask, Rita answers, and one follows up.
  const igThreads = [
    ['noa.levi.home', 'כמה חדרים יש בדירה? 😍', 'היי נועה, הדירה כוללת 4 חדרים ומרפסת שמש. שלחתי לך פרטים מלאים בהודעה פרטית.'],
    ['itay_barkan', 'יש חניה?', 'היי איתי, כן. חניה צמודה ומחסן. רוצה לתאם ביקור?'],
    ['michal.shaked', 'מה המחיר?', 'היי מיכל, המחיר נמסר בהודעה פרטית. שלחתי לך עכשיו את כל הפרטים.'],
    ['noa.levi.home', 'תודה! אפשר לראות ביום חמישי?', 'בשמחה נועה, קבעתי לך ביום חמישי ב17:00. אשלח תזכורת יום לפני.'],
  ];
  tables.campaign_logs.filter(post => post.channel === 'instagram' && post.status !== 'scheduled').forEach((post, i) => {
    const postId = `demo-ig-${i}`;
    Object.assign(post, { provider_message_id: postId, comment_count: igThreads.length });
    tables.engagement_events.push(...igThreads.map(([name, text, reply], j) => ({ id: `demo-ig-eng-${i}-${j}`, user_id: owner, workspace_owner_id: owner, platform: 'instagram', sender_handle: name, inbound_text: text, ai_reply_text: reply, status: 'replied', sentiment: 'positive', external_id: `demo-ig-c-${i}-${j}`, external_post_id: postId, metadata: { from_name: name, simulated: true, ...(j === 3 ? { parent_id: `demo-ig-eng-${i}-0` } : {}) }, created_at: new Date(Date.now() - (6 - j) * 900000).toISOString(), is_archived: false })));
  });
  tables.fb_user_groups = groups.map(g => ({ workspace_owner_id: owner, group_id: g.id, group_name: g.name, group_icon: null, member_count: g.member_count }));
  tables.community_group_messages = messages.slice(0, 4).map((m, i) => ({ ...m, group_id: groups[0].id, sender_id: i % 2 ? owner : leads[0].id, sender_name: i % 2 ? 'ריטה' : 'נועה לוי' }));
  tables.community_chat_messages = messages.slice(0, 4).map((m, i) => ({ ...m, sender_id: i % 2 ? owner : leads[0].id, recipient_id: i % 2 ? leads[0].id : owner }));
  groups.forEach(g => Object.assign(g, { owner_id: owner, description: 'קבוצה מומצאת להדגמה', kind: 'discussion', unread_count: 2 }));
  listings.forEach(listing => Object.assign(listing, {
    price: listing.asking_price, house_number: '', affiliate_enabled: true,
    contact_options: { form: true, whatsapp: true, phone: true }, reward_types: { form: true, whatsapp: true, phone: true, closing: true },
    affiliate_tier1_amount: 25, affiliate_tier2_amount: 60, affiliate_tier3_amount: 120, affiliate_tier4_amount: listing.closing_reward,
    affiliate_tier4_type: 'fixed', closing_level: 3, reward_levels: { form: 2, whatsapp: 3, phone: 3 },
    attribution: { broker_name: name, office_name: persona.office, agency_logo_url: logo, broker_license_number: role === 'broker' ? '123456' : null, publisher_kind: role === 'developer' ? 'developer' : 'broker' },
  }));
  tables.affiliate_profiles = [{ user_id: owner, workspace_owner_id: owner, license_number: role === 'broker' ? '123456' : null, license_holder_name: name, license_status: role === 'broker' ? 'verified' : 'none', terms_accepted_at: now, terms_version: 'affiliate-marketing-2026-09', rita_auto_mode: true, auto_funnel_enabled: true }];
  tables.broker_license_verifications = role === 'broker' ? [{ user_id: owner, license_number: '123456', registry_holder_name: name }] : [];
  tables.closing_documents = ['sent', 'signed', 'signed'].map((status, i) => ({
    id: demoId(1200 + i), workspace_owner_id: owner, user_id: owner, lead_id: leads[i].id,
    title: ['הסכם סיור בנכס', 'הזמנת שירותי תיווך', 'חוזה שכירות'][i], status,
    template_key: 'tour_agreement', signer_name: leads[i].full_name, sign_token: null,
    pdf_path: null, signed_pdf_path: status === 'signed' ? 'demo-only/signed.pdf' : null,
    sent_at: now, viewed_at: now, signed_at: status === 'signed' ? now : null, created_at: now,
    approved_at: i === 2 ? now : null, approval_note: null, fields: { lead_name: leads[i].full_name },
  }));
  tables.credit_wallets = [{ user_id: owner, balance_ils: 310, locked_at: null, frozen: false }];
  tables.property_tours = tasks.slice(0, 2).map((task, i) => ({ ...task, owner_id: owner, id: demoId(1300 + i), client_name: leads[i].full_name, client_phone: leads[i].phone, client_email: null, property_title: listings[i].property_title, property_address: listings[i].address, status: 'pending', notes: 'הלקוח ביקש לראות גם את המחסן', whatsapp_sent_at: null }));
  tasks.forEach((task, i) => Object.assign(task.metadata, { lead_id: leads[i].id, listing_id: listings[i].id }));
  tables.interaction_activity_log.push(...['note', 'interaction'].map((action_type, i) => ({ id: demoId(1400 + i), user_id: owner, workspace_owner_id: owner, action_type, platform: 'phone', content: i ? 'הלקוחה מחפשת דירת ארבעה חדרים עם מרפסת, תקציב עד 2.8 מיליון, גמישה בכניסה.' : 'להכין תשריט ונסח טאבו לקראת הביקור בנכס.', metadata: { lead_id: leads[i].id, listing_id: listings[i].id }, created_at: now })));
  if (platformMode === 'brokers_only') {
    ledger.forEach((row, i) => Object.assign(row, { type: 'charge', amount_ils: -[2, 3, 5, 1, 4][i], amount: -[2, 3, 5, 1, 4][i], note: ['קמפיין נכסים בפייסבוק', 'הודעת וואטסאפ ללקוח', 'שיחת ריטה עם קונה', 'הודעת SMS לקונה', 'הכנת תוכן לפוסט'][i] }));
  }
  Object.assign(ledger[0] ?? {}, { type: 'action_charge', amount_ils: -1.25, amount: -5, note: 'social_post|5|קמפיין נכסים', campaign_breakdown: { posts_created: 5, groups_published: 12 }, listing_title: 'קמפיין נכסים שהושלם', reference_id: demoId(700), created_at: new Date(Date.now() - 2 * 86400000).toISOString() });
  // Top ups are sized so the wallet always lands on exactly 485 credits, the same number on every screen.
  const charged = ledger.reduce((sum,row) => sum + Number(row.amount_ils), 0);
  const lastTopup = Math.round((DEMO_WALLET_CREDITS / 4 - 100 - charged) * 100) / 100;
  ledger.push(...[60, 40, lastTopup].map((amount_ils, i) => ({ id: demoId(1600+i), user_id: owner, workspace_owner_id: owner, amount_ils, amount: amount_ils*4, type: 'topup', note: 'הפקדה בכרטיס אשראי', reference_id: null, created_at: new Date(Date.now() - (20-i*6)*86400000).toISOString() })));
  const balance = ledger.reduce((sum,row) => sum + Number(row.amount_ils), 0);
  tables.credit_wallets = [{ user_id: owner, balance_ils: balance, locked_at: null, frozen: false }];
  // Dashboard cards: listings Rita spotted in chats, lead to property matches and open market alerts.
  const board = buildRecordingDashboard(owner, leads.map(l => ({ id: String(l.id), full_name: (l.full_name as string) ?? null, phone_number: (l.phone_number as string) ?? null, preferences: { lead_kind: l.lead_kind } })), listings.map(l => ({ id: String(l.id), property_title: (l.property_title as string) ?? null, address: (l.address as string) ?? null, city: (l.city as string) ?? null, deal_type: (l.deal_type as string) ?? null })));
  // The property Rita spotted in a chat belongs to its own new seller, so sellers and sale properties stay equal.
  const spotter = leads.find(l => l.full_name === 'מירב אשכנזי');
  const spotted = board.pendingListings.filter(row => row.deal_type === 'sale').slice(0, 1).map(row => ({ ...row, extracted_from_lead_id: spotter?.id ?? row.extracted_from_lead_id, photos: [], images: [] }));
  if (spotter && spotted[0]) {
    Object.assign(spotter, { linked_listing_id: spotted[0].id, listing_id: spotted[0].id });
    for (const link of (tables.lead_listings ?? []) as DemoRow[]) if (link.lead_id === spotter.id) link.listing_id = spotted[0].id;
  }
  tables.listings = [...(tables.listings ?? listings), ...spotted];
  tables.deal_room_matches = board.matches.map(m => { const lead = leads.find(l => l.id === m.lead_id); const listing = listings.find(l => l.id === m.listing_id); return { ...m, leads: { full_name: lead?.full_name ?? null, profile_picture_url: lead?.avatar_url ?? null }, listings: { property_title: listing?.property_title ?? null, city: listing?.city ?? null } }; });
  tables.escalation_alerts = board.alerts;
  tables.buyer_search_jobs = board.buyerSearchJobs;
  projects.forEach((p,i) => { Object.assign(p, { photos: demoPropertyPhotos(i), images: demoPropertyPhotos(i), price_from: 2200000, available_units: 4, project_stage: 'construction', deal_type: 'sale' }); p.apartments.forEach((unit,j) => Object.assign(unit, { photos: demoPropertyPhotos(i+j), sqm: unit.area_sqm, size_sqm: unit.area_sqm })); });
  return { role, platformMode, owner, name, user, profile, workspaces: platformMode === 'brokers_only' ? workspaces.filter(w => w.is_self) : workspaces, roles: platformMode === 'brokers_only' ? ['agent'] : demoRoles[role], tables, listings, leads, developers, projects, groups, ledger };
}

export type PublicWorkspaceData = ReturnType<typeof createPublicWorkspaceData>;