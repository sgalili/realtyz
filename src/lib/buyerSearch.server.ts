import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@/integrations/supabase/types';
import { buyerPropertyMatches, normalizeBuyerProperty, type BuyerProperty } from './buyerMatching';

/** Claimed durable work, independent of any browser or progress-card lifetime. */
export async function runBuyerSearch(db: SupabaseClient<Database>, jobId: string) {
  const claim = await db.rpc('claim_buyer_search', { _id:jobId });
  if (claim.error) throw claim.error;
  const job = claim.data?.[0];
  if (!job) return { claimed:false };
  const criteria = job.criteria as Record<string,unknown>;
  const deadline = Date.now()+65000;
  let scanned = 0;
  const matches: BuyerProperty[] = [];
  const seen = new Set<string>();
  const sources: { source:string; status:string; count:number; error?:string }[] = [];
  const save = async (patch: Database['public']['Tables']['buyer_search_jobs']['Update']) => {
    const result = await db.from('buyer_search_jobs').update({ ...patch, updated_at:new Date().toISOString() }).eq('id',job.id).eq('workspace_owner_id',job.workspace_owner_id).eq('status','searching');
    if (result.error) throw result.error;
  };
  try {
    const mode = await db.rpc('get_public_platform_settings');
    if (mode.error || mode.data?.[0]?.platform_mode !== 'brokers_only') { await save({ status:'cancelled',step:'החיפוש הופסק' }); return { claimed:true,cancelled:true }; }
    const lead = await db.from('leads').select('id,is_demo,preferences').eq('id',job.lead_id).eq('workspace_owner_id',job.workspace_owner_id).maybeSingle();
    if (lead.error || !lead.data || lead.data.is_demo) throw new Error('כרטיס הלקוח אינו זמין');
    const preferences = lead.data.preferences as Record<string,unknown> | null;
    if (preferences?.['lead_kind'] !== 'buyer') { await save({ status:'cancelled',step:'החיפוש הופסק' }); return { claimed:true,cancelled:true }; }
    // The existing Yad2 synchronizer owns provider requests/pacing. Buyer searches
    // consume its timestamped feed; they never manufacture live-scrape claims.
    for (const source of ['yad2','crm','additional']) {
      await save({ step:source === 'yad2' ? 'יד2 · מלאי מסונכרן' : source === 'crm' ? 'נכסי המשרד' : 'מקורות נוספים' });
      let sourceCount = 0;
      try {
        for (let offset = 0; ; offset += 200) {
          if (Date.now() >= deadline) throw new Error('נשמרו תוצאות חלקיות; החיפוש הגיע למגבלת הזמן');
          const query = source === 'crm'
            ? db.from('listings').select('id,property_title,address,city,neighborhood,asking_price,rooms,sqm,deal_type,features,description,media_photos,source_url,floor,parking,elevator,available_from').eq('workspace_owner_id',job.workspace_owner_id).neq('status','discarded').order('id').range(offset,offset+199)
            : db.from('market_listings').select('id,source,title,address,city,neighborhood,price,rooms,sqm,deal_type,property_type,attributes,description,photos,source_url,floor,last_seen_at').gte('last_seen_at',new Date(Date.now()-3*86400000).toISOString()).order('id').range(offset,offset+199);
          if (source === 'yad2') query.eq('source','yad2');
          if (source === 'additional') query.neq('source','yad2');
          if (criteria['city'] && !Array.isArray(criteria['cities'])) query.eq('city',String(criteria['city']));
          if (criteria['deal_type']) query.eq('deal_type',String(criteria['deal_type']));
          const response = await query.abortSignal(AbortSignal.timeout(15000));
          if (response.error) throw response.error;
          const rows = response.data ?? [];
          scanned += rows.length; sourceCount += rows.length;
          for (const row of rows) {
            const property = normalizeBuyerProperty(row as unknown as Record<string,unknown>,source === 'crm' ? 'crm' : String('source' in row ? row.source : source));
            const key = property.url ?? `${property.source}:${property.id}`;
            if (!seen.has(key) && buyerPropertyMatches(criteria,property)) { seen.add(key); matches.push(property); }
          }
          await save({ scanned_count:scanned,matched_count:matches.length,matches:JSON.parse(JSON.stringify(matches)),sources:JSON.parse(JSON.stringify(sources)) });
          if (rows.length < 200) break;
        }
        sources.push({ source,status:'complete',count:sourceCount });
      } catch (error) {
        sources.push({ source,status:'failed',count:sourceCount,error:error instanceof Error ? error.message : 'המקור אינו זמין' });
      }
    }
    sources.push({ source:'facebook_marketplace',status:'unavailable',count:0 });
    const failed = sources.some(s => s.status === 'failed');
    await save({ status:failed ? (matches.length ? 'partial' : 'failed') : 'complete',step:failed ? 'החיפוש הושלם חלקית' : 'החיפוש הושלם',sources:JSON.parse(JSON.stringify(sources)),lease_until:null,error:failed ? 'חלק מהמקורות אינם זמינים' : null });
    return { claimed:true,matched:matches.length,scanned };
  } catch (error) {
    await save({ status:'failed',step:'החיפוש לא הושלם',error:error instanceof Error ? error.message : 'שגיאה בחיפוש',lease_until:null });
    throw error;
  }
}