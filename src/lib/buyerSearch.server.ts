import { parseBuyerBudget } from './buyerBudget';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@/integrations/supabase/types';
import { normalizeBuyerCriteria } from './buyerCriteriaText';
import { buyerPropertyScore, missingCriticalCriteria, normalizeBuyerProperty, rankBuyerProperties, type BuyerProperty } from './buyerMatching';
import { dealTypeForKind, extractChatRequirements, mergeChatRequirements } from './clientRequirements.server';
import { buildYad2AiQuery } from './yad2AiQuery';

/** Claimed durable work, independent of any browser or progress-card lifetime. */
/** One bounded live query per requested city (max 3), with buyer filters. */
export function yad2LiveQueries(criteria: Record<string,unknown>) {
  const cities = (Array.isArray(criteria['cities']) ? criteria['cities'] : [criteria['city']]).map(c => String(c ?? '').trim()).filter(Boolean).slice(0,3);
  const num = (v: unknown) => { const n = Number(typeof v === 'string' ? v.replace(/,/g,'') : v); return v !== null && v !== '' && Number.isFinite(n) ? n : undefined; };
  const range = parseBuyerBudget(criteria['budget_range']);
  const hood = Array.isArray(criteria['neighborhoods']) ? criteria['neighborhoods'][0] : criteria['neighborhood'];
  return cities.map(city => ({
    city, listing_type:criteria['deal_type'] === 'rent' ? 'rent' : 'sale',
    min_price:num(criteria['budget_min']) ?? (range?.budget_min ?? undefined),
    max_price:num(criteria['budget_max']) ?? (range?.budget_max ?? undefined),
    rooms_min:num(criteria['rooms_min']) ?? num(criteria['rooms']), rooms_max:num(criteria['rooms_max']),
    sqm_min:num(criteria['sqm_min']) ?? num(criteria['sqm']), sqm_max:num(criteria['sqm_max']),
    // Native Yad2 AI receives the full Hebrew request; structured fallback keeps area filtering local.
    neighborhood:undefined, query:buildYad2AiQuery(criteria), ai_search:true, preferred_neighborhood:hood ? String(hood) : undefined,
    property_type:criteria['property_type'], amenities:Object.fromEntries(['parking','elevator','balcony','mamad','storage','bicycle_storage','pets','accessibility','furnished','balcony_types','view_type','proximity','move_in_date'].filter(k => criteria[k] != null).map(k => [k,criteria[k]])),
    // A neighborhood narrows the city a lot, so read more pages to keep enough exact results after the local filter.
    limit:hood ? 60 : 30, pages:hood ? 3 : 1,
  }));
}

class BuyerSearchStoppedError extends Error {}

export async function cancelBuyerSearchJob(db: SupabaseClient<Database>, jobId: string, workspaceOwnerId: string) {
  const result = await db.from('buyer_search_jobs').update({
    status:'cancelled', step:'החיפוש בוטל', lease_until:null, error:null, updated_at:new Date().toISOString(),
  }).eq('id',jobId).eq('workspace_owner_id',workspaceOwnerId).in('status',['queued','searching']).select('id');
  if (result.error) throw result.error;
  return { cancelled:(result.data?.length ?? 0) > 0 };
}

export async function runBuyerSearch(db: SupabaseClient<Database>, jobId: string) {
  const claim = await db.rpc('claim_buyer_search', { _id:jobId });
  if (claim.error) throw claim.error;
  const job = claim.data?.[0];
  if (!job) return { claimed:false };
  let criteria = job.criteria as Record<string,unknown>;
  const deadline = Date.now()+150000;
  const poolDeadline = Date.now()+35000;
  let scanned = 0;
  const matches: BuyerProperty[] = [];
  const seen = new Set<string>();
  const sources: { source:string; status:string; count:number; error?:string }[] = [];
  const save = async (patch: Database['public']['Tables']['buyer_search_jobs']['Update']) => {
    const query = db.from('buyer_search_jobs').update({ ...patch, updated_at:new Date().toISOString() }).eq('id',job.id).eq('workspace_owner_id',job.workspace_owner_id).eq('status','searching');
    if (job.lease_until) query.eq('lease_until',job.lease_until);
    const result = await query.select('id');
    if (result.error) throw result.error;
    // Cancellation (or a newer lease) wins immediately: no later result or failure write is allowed.
    if (!result.data?.length) throw new BuyerSearchStoppedError('החיפוש הופסק');
  };
  try {
    const mode = await db.rpc('get_public_platform_settings');
    if (mode.error || mode.data?.[0]?.platform_mode !== 'brokers_only') { await save({ status:'cancelled',step:'החיפוש הופסק' }); return { claimed:true,cancelled:true }; }
    const lead = await db.from('leads').select('id,is_demo,preferences,lead_category').eq('id',job.lead_id).eq('workspace_owner_id',job.workspace_owner_id).maybeSingle();
    if (lead.error || !lead.data || lead.data.is_demo) throw new Error('כרטיס הלקוח אינו זמין');
    const preferences = lead.data.preferences as Record<string,unknown> | null;
    const { resolveBuyerLeadKind } = await import('./buyerLeadKind');
    const kind = resolveBuyerLeadKind(preferences?.['lead_kind'],lead.data.lead_category,criteria['lead_kind']);
    if (kind !== 'buyer' && kind !== 'renter') { await save({ status:'cancelled',step:'החיפוש הופסק' }); return { claimed:true,cancelled:true }; }
    // Full requirements profile: card fields first, then facts stated explicitly in chats, messages and the activity log.
    await save({ step:'בניית פרופיל דרישות' });
    let chatCriteria: Record<string,unknown> = {};
    try { chatCriteria = (await extractChatRequirements(db,job.lead_id,job.workspace_owner_id)).criteria; } catch { chatCriteria = {}; }
    // Requirement chips such as "3-4 חדרים הרצליה" become city, rooms and budget before the search and the critical-facts check.
    criteria = normalizeBuyerCriteria({ ...mergeChatRequirements(criteria,chatCriteria),deal_type:dealTypeForKind(kind) });
    await db.from('leads').update({ preferences:JSON.parse(JSON.stringify({ ...(preferences ?? {}),chat_requirements:chatCriteria })) }).eq('id',job.lead_id).eq('workspace_owner_id',job.workspace_owner_id);
    const missing = missingCriticalCriteria(criteria);
    if (missing.length) { await save({ status:'failed',step:'חסרים נתונים קריטיים',error:`לא בוצע חיפוש: חסרים בכרטיס ${missing.join(', ')}. אין התאמה מדויקת בלי הנתונים האלה.`,criteria:JSON.parse(JSON.stringify(criteria)),lease_until:null }); return { claimed:true,matched:0,scanned:0 }; }
    // What was already sent to this client, and what the client said about it: a property sent before (same ad or same details) is skipped unless its price dropped, and the reasons the client gave steer the search.
    const { findSend, significantChange } = await import('./propertySendHistory');
    let sends: import('./propertySendHistory').PropertySend[] = [];
    // The history never blocks a search: without it every match is shown as before.
    try { sends = ((await (db as any).from('lead_property_sends').select('id,lead_id,listing_id,source,external_id,url,fingerprint,snapshot,sent_at,response,response_note,responded_at').eq('lead_id',job.lead_id).eq('workspace_owner_id',job.workspace_owner_id).limit(500))?.data ?? []); } catch { sends = []; }
    const feedback = sends.filter(s => s.response === 'rejected' && s.response_note?.trim()).map(s => s.response_note!.trim()).slice(0,8);
    if (feedback.length) criteria = { ...criteria,client_feedback:feedback.join('; ') };
    await save({ criteria:JSON.parse(JSON.stringify(criteria)) });
    const consider = (property: BuyerProperty, key: string) => {
      if (seen.has(key)) return;
      const earlier = sends.length ? findSend(property,sends) : null;
      if (earlier && !significantChange(property,earlier)) { seen.add(key); return; }
      const match = buyerPropertyScore(criteria,property);
      if (match.eligible) { seen.add(key); matches.push(property); }
    };
    // The existing Yad2 synchronizer owns provider requests/pacing. Buyer searches
    // consume its timestamped feed; they never manufacture live-scrape claims.
    // Internal pool first: own inventory, other brokers' publicly published
    // inventory (public-safe columns only), every stored Yad2 scan, other feeds.
    // Stage 1: Yad2 (stored scans, then live search). Stage 2: internal inventory. Shared keys prevent duplicates.
    for (const source of ['yad2']) {
      await save({ step:({ crm:'נכסי המשרד',network:'נכסי מתווכים',yad2:'יד2 · מאגר',additional:'מקורות נוספים' } as Record<string,string>)[source] });
      let sourceCount = 0;
      try {
        for (let offset = 0; ; offset += 200) {
          if (Date.now() >= poolDeadline) throw new Error('נשמרו תוצאות חלקיות; החיפוש הגיע למגבלת הזמן');
          const listingCols = 'id,property_title,address,city,neighborhood,asking_price,rooms,sqm,deal_type,features,description,media_photos,source_url,floor,parking,elevator,available_from,attributes';
          const query = source === 'crm'
            ? db.from('listings').select(listingCols).eq('workspace_owner_id',job.workspace_owner_id).neq('status','discarded').order('id').range(offset,offset+199)
            : source === 'network'
              ? db.from('listings').select(listingCols).neq('workspace_owner_id',job.workspace_owner_id).eq('is_published',true).neq('status','discarded').order('id').range(offset,offset+199)
              : db.from('market_listings').select('id,source,title,address,city,neighborhood,price,rooms,sqm,deal_type,property_type,attributes,description,photos,source_url,floor,last_seen_at,raw').gte('last_seen_at',new Date(Date.now()-30*86400000).toISOString()).order('id').range(offset,offset+199);
          if (source === 'yad2') query.eq('source','yad2');
          if (source === 'additional') query.neq('source','yad2');
          // Apply normalized location checks in the shared matcher, not an exact SQL spelling filter.
          if (criteria['deal_type']) query.eq('deal_type',String(criteria['deal_type']));
          const response = await query.abortSignal(AbortSignal.timeout(15000));
          if (response.error) throw response.error;
          const rows = response.data ?? [];
          scanned += rows.length; sourceCount += rows.length;
          for (const row of rows) {
            const property = normalizeBuyerProperty(row as unknown as Record<string,unknown>,source === 'crm' || source === 'network' ? source : String('source' in row ? row.source : source));
            const key = property.url ?? `${property.source}:${property.id}`;
            consider(property,key);
          }
          await save({ scanned_count:scanned,matched_count:matches.length,matches:JSON.parse(JSON.stringify(rankBuyerProperties(criteria,matches))),sources:JSON.parse(JSON.stringify(sources)) });
          if (rows.length < 200) break;
        }
        sources.push({ source,status:'complete',count:sourceCount });
      } catch (error) {
        if (error instanceof BuyerSearchStoppedError) throw error;
        sources.push({ source,status:'failed',count:sourceCount,error:error instanceof Error ? error.message : 'המקור אינו זמין' });
      }
    }
    // Live Yad2 search through the existing Bright Data scraper. The scraper
    // validates this job and stores every scanned row in the shared pool.
    await save({ step:'יד2 · חיפוש חי' });
    let liveCount = 0, liveFailures = 0, livePartial = false;
    try {
      const url = process.env['SUPABASE_URL'], key = process.env['SUPABASE_SERVICE_ROLE_KEY'];
      if (!url || !key) throw new Error('החיבור ליד2 אינו זמין');
      const live = yad2LiveQueries(criteria);
      for (const body of live) {
        await save({});
        if (Date.now() >= deadline) throw new Error('נשמרו תוצאות חלקיות');
        type LivePayload = { results?: Record<string,unknown>[]; error?:string; connected?:boolean; partial?:boolean; retry_after_ms?:number };
        const call = async (payloadBody: Record<string,unknown>): Promise<LivePayload> => {
          const response = await fetch(`${url}/functions/v1/yad2-unlocker`,{ method:'POST',headers:{ Authorization:`Bearer ${key}`,'Content-Type':'application/json' },body:JSON.stringify({ ...payloadBody,owner_id:job.workspace_owner_id,buyer_search_job_id:job.id }),signal:AbortSignal.timeout(Math.max(1,Math.min(100000,deadline-Date.now()))) });
          const parsed = await response.json().catch(() => ({})) as LivePayload;
          if (!response.ok && response.status !== 429) return { ...parsed,error:parsed.error ?? `http_${response.status}` };
          return response.status === 429 ? { ...parsed,error:'rate_limited' } : parsed;
        };
        let payload = await call(body);
        // Empty native-AI results also trigger the structured fallback; sparse optional facts stay local ranking signals.
        if ((payload.error || payload.connected === false || !(payload.results ?? []).length) && deadline-Date.now() > 20000) {
          if (payload.retry_after_ms) await new Promise(r => setTimeout(r,Math.min(8000,payload.retry_after_ms ?? 0)));
          payload = await call({ city:body.city,listing_type:body.listing_type,min_price:body.min_price,max_price:body.max_price,rooms_min:body.rooms_min,rooms_max:body.rooms_max,sqm_min:body.sqm_min,ai_search:false,limit:body.preferred_neighborhood ? 60 : 40,pages:body.preferred_neighborhood ? 3 : 1 });
        }
        if ((payload.error || payload.connected === false) && !(payload.results ?? []).length) { liveFailures++; continue; }
        for (const row of payload.results ?? []) {
          liveCount++; scanned++;
          const property = normalizeBuyerProperty({ ...row,id:row['external_id'] ?? row['source_url'],deal_type:row['deal_type'] ?? (body.listing_type === 'rent' ? 'rent' : 'sale') },'yad2');
          const key2 = property.url ?? `yad2:${property.id}`;
          consider(property,key2);
        }
        if (payload.partial) livePartial = true;
        await save({ scanned_count:scanned,matched_count:matches.length,matches:JSON.parse(JSON.stringify(rankBuyerProperties(criteria,matches))) });
      }
      if (live.length && liveFailures === live.length) throw new Error('יד2 לא השלים את הסריקה');
      sources.push({ source:'yad2_live',status:liveFailures || livePartial ? 'partial' : 'complete',count:liveCount });
    } catch (error) {
      if (error instanceof BuyerSearchStoppedError) throw error;
      sources.push({ source:'yad2_live',status:'failed',count:liveCount,error:error instanceof Error ? error.message : 'יד2 אינו זמין' });
    }
    const poolDeadline2 = Date.now()+35000;
    for (const source of ['crm','network','additional']) {
      await save({ step:({ crm:'נכסי המשרד',network:'נכסי מתווכים',yad2:'יד2 · מאגר',additional:'מקורות נוספים' } as Record<string,string>)[source] });
      let sourceCount = 0;
      try {
        for (let offset = 0; ; offset += 200) {
          if (Date.now() >= poolDeadline2) throw new Error('נשמרו תוצאות חלקיות; החיפוש הגיע למגבלת הזמן');
          const listingCols = 'id,property_title,address,city,neighborhood,asking_price,rooms,sqm,deal_type,features,description,media_photos,source_url,floor,parking,elevator,available_from,attributes';
          const query = source === 'crm'
            ? db.from('listings').select(listingCols).eq('workspace_owner_id',job.workspace_owner_id).neq('status','discarded').order('id').range(offset,offset+199)
            : source === 'network'
              ? db.from('listings').select(listingCols).neq('workspace_owner_id',job.workspace_owner_id).eq('is_published',true).neq('status','discarded').order('id').range(offset,offset+199)
              : db.from('market_listings').select('id,source,title,address,city,neighborhood,price,rooms,sqm,deal_type,property_type,attributes,description,photos,source_url,floor,last_seen_at,raw').gte('last_seen_at',new Date(Date.now()-30*86400000).toISOString()).order('id').range(offset,offset+199);
          if (source === 'yad2') query.eq('source','yad2');
          if (source === 'additional') query.neq('source','yad2');
          // Apply normalized location checks in the shared matcher, not an exact SQL spelling filter.
          if (criteria['deal_type']) query.eq('deal_type',String(criteria['deal_type']));
          const response = await query.abortSignal(AbortSignal.timeout(15000));
          if (response.error) throw response.error;
          const rows = response.data ?? [];
          scanned += rows.length; sourceCount += rows.length;
          for (const row of rows) {
            const property = normalizeBuyerProperty(row as unknown as Record<string,unknown>,source === 'crm' || source === 'network' ? source : String('source' in row ? row.source : source));
            const key = property.url ?? `${property.source}:${property.id}`;
            consider(property,key);
          }
          await save({ scanned_count:scanned,matched_count:matches.length,matches:JSON.parse(JSON.stringify(rankBuyerProperties(criteria,matches))),sources:JSON.parse(JSON.stringify(sources)) });
          if (rows.length < 200) break;
        }
        sources.push({ source,status:'complete',count:sourceCount });
      } catch (error) {
        if (error instanceof BuyerSearchStoppedError) throw error;
        sources.push({ source,status:'failed',count:sourceCount,error:error instanceof Error ? error.message : 'המקור אינו זמין' });
      }
    }
    const failed = sources.some(s => s.status === 'failed' || s.status === 'partial');
    await save({ status:failed ? 'partial' : 'complete',step:failed ? 'החיפוש הושלם חלקית' : 'החיפוש הושלם',sources:JSON.parse(JSON.stringify(sources)),lease_until:null,error:null });
    return { claimed:true,matched:matches.length,scanned };
  } catch (error) {
    if (error instanceof BuyerSearchStoppedError) return { claimed:true,cancelled:true };
    await save({ status:'failed',step:'החיפוש לא הושלם',error:error instanceof Error ? error.message : 'שגיאה בחיפוש',lease_until:null });
    throw error;
  }
}