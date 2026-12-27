/**
 * Automatic matching rounds (09:00, 13:00, 18:00 Israel time).
 * After a client's scan, Rita prepares one draft with up to 3 new properties that pass every must-have.
 * Sellers and landlords: a new office property is offered to the workspace's buyers or renters that fit it.
 * Nothing is sent here: every draft waits for the broker's approval in the client's chat (approval_queue).
 */
import { buyerPropertyScore, normalizeBuyerProperty, type BuyerProperty } from './buyerMatching';
import { resolveBuyerLeadKind } from './buyerLeadKind';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Db = any;
const SITE = 'https://toraff.co.il';
const MAX_PER_DRAFT = 3;
const SOURCE_LABEL: Record<string, string> = { yad2: 'יד2', crm: 'נכסי המשרד', madlan: 'מדלן', facebook: 'פייסבוק', network: 'נכסי מתווכים', additional: 'מקורות נוספים' };

export type AutoMatchItem = { key: string; title: string; url: string | null; source: string; availability: string; must_haves: string[]; open_house: string | null; price: number | null };

export const propertyKey = (p: Pick<BuyerProperty, 'source' | 'id'>) => `${p.source}:${p.id}`;
const firstName = (name: unknown) => String(name ?? '').trim().split(/\s+/)[0] ?? '';
const priceText = (n: number | null) => (n ? `${Math.round(n).toLocaleString('he-IL')} ₪` : '');

/** "בית פתוח" written in the ad, with the words around it (date and hour when the ad gives them). */
export function openHouseNote(description: string): string | null {
  const m = /בית פתוח[^.\n]{0,60}/.exec(description || '');
  return m ? m[0].trim() : null;
}

function availabilityText(p: BuyerProperty, now = Date.now()): string {
  const from = p.attributes?.['available_from'] ?? p.attributes?.['move_in_date'];
  const parts: string[] = [];
  if (from) parts.push(`כניסה: ${String(from).slice(0, 10)}`);
  if (p.last_seen_at) {
    const days = Math.max(0, Math.floor((now - Date.parse(p.last_seen_at)) / 86400000));
    parts.push(days === 0 ? 'המודעה פעילה היום' : days === 1 ? 'המודעה נראתה אתמול' : `המודעה נראתה לפני ${days} ימים`);
  }
  return parts.join(' · ') || 'זמינות לא צוינה';
}

/** The memory teaches the next rounds: a neighborhood rejected twice with nothing sent there is skipped. */
export function learnedSkips(memory: { neighborhood: string | null; status: string }[]): Set<string> {
  const byHood = new Map<string, { rejected: number; sent: number }>();
  for (const m of memory) {
    const hood = (m.neighborhood ?? '').trim();
    if (!hood) continue;
    const row = byHood.get(hood) ?? { rejected: 0, sent: 0 };
    if (m.status === 'rejected') row.rejected++;
    if (m.status === 'sent') row.sent++;
    byHood.set(hood, row);
  }
  return new Set([...byHood].filter(([, v]) => v.rejected >= 2 && v.sent === 0).map(([k]) => k));
}

/** Picks up to 3 properties never offered before that pass every must-have of the client's card. */
export function pickNewMatches(criteria: Record<string, unknown>, candidates: BuyerProperty[], memory: { property_key: string; property_url: string | null; neighborhood: string | null; status: string }[]): BuyerProperty[] {
  const known = new Set(memory.flatMap(m => [m.property_key, m.property_url].filter(Boolean) as string[]));
  const skip = learnedSkips(memory);
  const out: BuyerProperty[] = [];
  for (const p of candidates) {
    if (out.length >= MAX_PER_DRAFT) break;
    if (known.has(propertyKey(p)) || (p.url && known.has(p.url))) continue;
    if (p.neighborhood && skip.has(p.neighborhood.trim())) continue;
    let fit;
    try { fit = buyerPropertyScore(criteria, p); } catch { continue; }
    if (!fit.eligible || fit.mismatches.length > 0) continue;
    out.push(p);
  }
  return out;
}

function itemFor(p: BuyerProperty, link: string | null): AutoMatchItem {
  return {
    key: propertyKey(p), title: [p.title || p.address, p.rooms ? `${p.rooms} חדרים` : '', p.neighborhood || p.city].filter(Boolean).join(', '),
    url: link, source: SOURCE_LABEL[p.source] ?? p.source, availability: availabilityText(p),
    must_haves: (p.match_reasons ?? []).slice(0, 6), open_house: openHouseNote(p.description), price: p.price,
  };
}

export function clientMessage(name: unknown, items: AutoMatchItem[], reverse = false): string {
  const hi = firstName(name) ? `היי ${firstName(name)}` : 'היי';
  const intro = reverse ? 'נכנס אליי נכס חדש שמתאים בדיוק למה שחיפשת:' : items.length === 1 ? 'מצאתי נכס חדש שמתאים למה שחיפשת:' : `מצאתי ${items.length} נכסים חדשים שמתאימים למה שחיפשת:`;
  const lines = items.map((it, i) => [`${items.length > 1 ? `${i + 1}. ` : ''}${it.title}${it.price ? `, ${priceText(it.price)}` : ''}`, it.open_house ? it.open_house : '', it.url ?? ''].filter(Boolean).join('\n'));
  return `${hi}, ${intro}\n\n${lines.join('\n\n')}\n\nאשמח לתאם סיור בזמן שנוח לך.`;
}

async function linkFor(db: Db, p: BuyerProperty): Promise<string | null> {
  if (p.source !== 'crm') return p.url;
  const { data } = await db.from('listings').select('slug').eq('id', p.id).maybeSingle();
  return `${SITE}/p/${(data as { slug?: string } | null)?.slug || p.id}`;
}

/** Creates the draft and the memory rows; also a task for every open house named in an ad. */
async function proposeDraft(db: Db, workspaceId: string, lead: Record<string, unknown>, picked: BuyerProperty[], direction: 'client' | 'reverse'): Promise<boolean> {
  const leadId = String(lead['id']);
  const items: AutoMatchItem[] = [];
  for (const p of picked) items.push(itemFor(p, await linkFor(db, p)));
  const text = clientMessage(lead['full_name'], items, direction === 'reverse');
  const { data: draft, error } = await db.from('approval_queue').insert({
    user_id: workspaceId, content_type: 'chat_reply', platform: 'whatsapp', target_lead_id: leadId,
    target_label: lead['full_name'] ?? null, title: `נכסים מתאימים ל${String(lead['full_name'] ?? 'לקוח')}`,
    proposed_content: text, status: 'pending', created_by_ai: true, requires_human_review: true, confidence_score: 85,
    metadata: { auto_match: true, direction, auto_match_items: items },
  }).select('id').single();
  if (error || !draft) return false;
  await db.from('lead_match_memory').upsert(picked.map(p => ({
    lead_id: leadId, property_key: propertyKey(p), workspace_owner_id: workspaceId, property_url: p.url,
    neighborhood: p.neighborhood || null, price: p.price, direction, status: 'suggested', draft_id: draft.id,
  })), { onConflict: 'lead_id,property_key', ignoreDuplicates: true });
  const name = String(lead['full_name'] ?? 'לקוח');
  for (const it of items.filter(i => i.open_house)) {
    const calendar = `https://calendar.google.com/calendar/render?action=TEMPLATE&text=${encodeURIComponent(`בית פתוח: ${it.title}`)}&details=${encodeURIComponent(`${it.open_house}\n${it.url ?? ''}\nעבור ${name}`)}`;
    await db.from('scheduled_items').insert({
      user_id: workspaceId, title: `בית פתוח: ${it.title}`, content: `${it.open_house}\nמתאים ל${name}\n${it.url ?? ''}\nהוספה ליומן: ${calendar}`,
      item_type: 'task', channel: 'internal', status: 'pending', scheduled_for: new Date().toISOString(),
      metadata: { lead_id: leadId, lead_name: name, priority: 'high', action_type: 'open_house', property_link: it.url, calendar_url: calendar },
    });
    await db.from('notifications').insert({ user_id: workspaceId, lead_id: leadId, event_type: 'open_house', title: 'בית פתוח בנכס מתאים', body: `${it.title}: ${it.open_house}`, deep_link: `/inbox?lead=${leadId}`, channel: 'in_app', delivered: true });
  }
  return true;
}

async function readyForDraft(db: Db, workspaceId: string, leadId: string): Promise<boolean> {
  // One pending draft per client: Rita does not pile a new one over an unanswered draft.
  const { data } = await db.from('approval_queue').select('id').eq('user_id', workspaceId).eq('target_lead_id', leadId).eq('content_type', 'chat_reply').eq('status', 'pending').limit(1);
  return !(data ?? []).length;
}

/** After a scan: new matching properties for this buyer or renter become one draft for approval. */
export async function proposeMatchesForLead(db: Db, workspaceId: string, leadId: string): Promise<{ proposed: number }> {
  const { data: lead } = await db.from('leads').select('id,full_name,phone_number,preferences,city,neighborhood,deal_type,wa_opt_out,is_demo,lead_category').eq('id', leadId).eq('workspace_owner_id', workspaceId).maybeSingle();
  if (!lead || lead.is_demo || lead.wa_opt_out || !lead.phone_number) return { proposed: 0 };
  if (!(await readyForDraft(db, workspaceId, leadId))) return { proposed: 0 };
  const { data: job } = await db.from('buyer_search_jobs').select('criteria,matches').eq('lead_id', leadId).eq('workspace_owner_id', workspaceId).in('status', ['complete', 'partial']).order('created_at', { ascending: false }).limit(1).maybeSingle();
  const candidates = (Array.isArray(job?.matches) ? job.matches : []) as BuyerProperty[];
  if (!candidates.length) return { proposed: 0 };
  const prefs = (lead.preferences && typeof lead.preferences === 'object' ? lead.preferences : {}) as Record<string, unknown>;
  const criteria = { ...(job?.criteria ?? {}), ...prefs };
  const { data: memory } = await db.from('lead_match_memory').select('property_key,property_url,neighborhood,status').eq('lead_id', leadId);
  const picked = pickNewMatches(criteria, candidates, memory ?? []);
  if (!picked.length) return { proposed: 0 };
  return { proposed: (await proposeDraft(db, workspaceId, lead, picked, 'client')) ? picked.length : 0 };
}

/** Sellers and landlords: office properties added in the last 3 days are offered to buyers or renters that fit them. */
export async function reverseMatchForWorkspace(db: Db, workspaceId: string): Promise<{ proposed: number }> {
  const since = new Date(Date.now() - 3 * 86400000).toISOString();
  const cols = 'id,property_title,address,city,neighborhood,asking_price,rooms,sqm,deal_type,features,description,media_photos,source_url,floor,parking,elevator,available_from,attributes,status';
  const { data: listings } = await db.from('listings').select(cols).eq('workspace_owner_id', workspaceId).gte('created_at', since).not('status', 'in', '(discarded,sold,rented,archived)').limit(30);
  if (!(listings ?? []).length) return { proposed: 0 };
  const { data: clients } = await db.from('leads').select('id,full_name,phone_number,preferences,city,neighborhood,deal_type,wa_opt_out,is_demo,lead_category').eq('workspace_owner_id', workspaceId).eq('wa_opt_out', false).not('phone_number', 'is', null).limit(1000);
  let proposed = 0;
  for (const row of listings ?? []) {
    const property = { ...normalizeBuyerProperty(row as Record<string, unknown>, 'crm'), last_seen_at: new Date().toISOString() };
    for (const lead of clients ?? []) {
      if (proposed >= 40) return { proposed };
      const prefs = (lead.preferences && typeof lead.preferences === 'object' ? lead.preferences : {}) as Record<string, unknown>;
      const kind = resolveBuyerLeadKind(prefs['lead_kind'], lead.lead_category);
      if (!kind || lead.is_demo) continue;
      const criteria = { ...prefs, city: prefs['city'] ?? lead.city, neighborhood: prefs['neighborhood'] ?? lead.neighborhood, deal_type: kind === 'renter' ? 'rent' : 'sale' };
      const { data: memory } = await db.from('lead_match_memory').select('property_key,property_url,neighborhood,status').eq('lead_id', lead.id);
      const picked = pickNewMatches(criteria, [property], memory ?? []);
      if (!picked.length || !(await readyForDraft(db, workspaceId, lead.id))) continue;
      if (await proposeDraft(db, workspaceId, lead, picked, 'reverse')) proposed++;
    }
  }
  return { proposed };
}

/** 19:00: one in-app report of the clients that need attention today (once a day per workspace). */
export async function dailyAttentionReport(db: Db, workspaceId: string): Promise<{ sent: boolean }> {
  // The report runs once at 19:00, so anything from the last 20 hours is today's report.
  const startIso = new Date(Date.now() - 20 * 3600000).toISOString();
  const { data: already } = await db.from('notifications').select('id').eq('user_id', workspaceId).eq('event_type', 'daily_attention_report').gte('created_at', startIso).limit(1);
  if ((already ?? []).length) return { sent: false };
  const { data: drafts } = await db.from('approval_queue').select('target_lead_id,target_label,metadata').eq('user_id', workspaceId).eq('content_type', 'chat_reply').eq('status', 'pending').limit(200);
  const { data: leads } = await db.from('leads').select('id,full_name').eq('workspace_owner_id', workspaceId).gte('last_interaction_at', new Date(Date.now() - 3 * 86400000).toISOString()).limit(300);
  const ids = (leads ?? []).map((l: { id: string }) => l.id);
  const waiting: string[] = [];
  if (ids.length) {
    const { data: msgs } = await db.from('messages').select('lead_id,direction,created_at').in('lead_id', ids).gte('created_at', new Date(Date.now() - 3 * 86400000).toISOString()).order('created_at', { ascending: false }).limit(2000);
    const last = new Map<string, { direction: string; created_at: string }>();
    for (const m of msgs ?? []) if (!last.has(m.lead_id)) last.set(m.lead_id, m);
    for (const l of leads ?? []) {
      const m = last.get(l.id);
      if (m && m.direction === 'inbound' && Date.now() - Date.parse(m.created_at) > 2 * 3600000) waiting.push(l.full_name || 'לקוח');
    }
  }
  const matches = (drafts ?? []).filter((d: { metadata?: { auto_match?: boolean } }) => d.metadata?.auto_match).length;
  const otherDrafts = (drafts ?? []).length - matches;
  if (!waiting.length && !(drafts ?? []).length) return { sent: false };
  const parts = [
    waiting.length ? `${waiting.length} לקוחות מחכים לתשובה: ${waiting.slice(0, 6).join(', ')}${waiting.length > 6 ? ' ועוד' : ''}` : '',
    matches ? `${matches} הצעות נכסים מחכות לאישורך` : '',
    otherDrafts ? `${otherDrafts} תשובות של ריטה מחכות לאישורך` : '',
  ].filter(Boolean);
  await db.from('notifications').insert({ user_id: workspaceId, event_type: 'daily_attention_report', title: 'סיכום היום: לקוחות שצריכים טיפול', body: parts.join('\n'), deep_link: '/inbox', channel: 'in_app', delivered: true });
  return { sent: true };
}
