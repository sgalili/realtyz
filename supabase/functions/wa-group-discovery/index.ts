import { corsHeaders } from 'npm:@supabase/supabase-js@2/cors';
import { z } from 'https://esm.sh/zod@3.25.76';
import { adminClient, requireCaller, canAccessWorkspace } from '../_shared/authz.ts';
import { reportDeployed } from '../_shared/deployMark.ts';
import { extractInviteCodes, contextAround, discoveryQueries, DISCOVERY_SEARCHES_PER_DAY, DISCOVERY_OPENS_PER_DAY } from '../_shared/waGroupDiscovery.ts';
reportDeployed('wa-group-discovery', '2026-12-20a');

// Finds public WhatsApp groups by the user's keywords and suggests them. It never joins a group by itself:
// the user taps to open each invitation in their own WhatsApp, a few a day, so their number is not put at risk.
const FIRECRAWL_API_KEY = Deno.env.get('FIRECRAWL_API_KEY');
const LOVABLE_API_KEY = Deno.env.get('LOVABLE_API_KEY');
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });

const schema = z.discriminatedUnion('action', [
  z.object({ action: z.literal('search'), workspace: z.string().uuid(), keywords: z.array(z.string().trim().min(2).max(40)).min(1).max(6), area: z.string().trim().max(60).default('') }),
  z.object({ action: z.literal('open'), workspace: z.string().uuid(), id: z.string().uuid() }),
  z.object({ action: z.literal('mark'), workspace: z.string().uuid(), id: z.string().uuid(), status: z.enum(['joined', 'dismissed', 'suggested']) }),
]);

type Hit = { url: string; title: string; text: string };

async function search(query: string): Promise<Hit[]> {
  if (!FIRECRAWL_API_KEY) return [];
  try {
    const r = await fetch('https://api.firecrawl.dev/v2/search', {
      method: 'POST', headers: { Authorization: `Bearer ${FIRECRAWL_API_KEY}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ query, limit: 10, lang: 'he', country: 'il', scrapeOptions: { formats: ['markdown'], onlyMainContent: false } }),
      signal: AbortSignal.timeout(45000),
    });
    if (!r.ok) { console.warn('[wa-group-discovery] search', r.status); return []; }
    const j = await r.json();
    const items: any[] = j?.data?.web ?? j?.data ?? j?.web ?? [];
    return items.map(it => ({ url: String(it?.url ?? ''), title: String(it?.title ?? it?.metadata?.title ?? ''), text: `${it?.description ?? ''}\n${it?.markdown ?? ''}` }));
  } catch (e) { console.warn('[wa-group-discovery] search error', e instanceof Error ? e.message : e); return []; }
}

type Candidate = { code: string; source_url: string; source_title: string; context: string };
type Judged = { code: string; title: string; reason: string; score: number };

/** Rita judges each candidate from the words around it: what the group is, and how well it fits the keywords and area. */
async function judge(candidates: Candidate[], keywords: string[], area: string): Promise<Judged[]> {
  const fallback = candidates.map(c => ({ code: c.code, title: c.source_title.slice(0, 80) || 'קבוצת וואטסאפ', reason: 'נמצא קישור הצטרפות ציבורי בחיפוש', score: 40 }));
  if (!LOVABLE_API_KEY || !candidates.length) return fallback;
  const list = candidates.map((c, i) => `${i + 1}. code=${c.code}\nמקור: ${c.source_title} (${c.source_url})\nהקשר: ${c.context}`).join('\n\n');
  try {
    const r = await fetch('https://ai.gateway.lovable.dev/v1/chat/completions', {
      method: 'POST', headers: { Authorization: `Bearer ${LOVABLE_API_KEY}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: 'google/gemini-2.5-flash', temperature: 0.2, max_tokens: 2500,
        response_format: { type: 'json_object' },
        messages: [
          { role: 'system', content: 'את ריטה. מתווך נדל"ן מחפש קבוצות וואטסאפ ציבוריות לפי מילות מפתח ואזור. לכל מועמד החזירי JSON בלבד: {"items":[{"code":"...","title":"שם משוער לקבוצה בעברית","reason":"משפט קצר למה מתאימה או לא","score":0-100}]}. ציון גבוה רק לקבוצה שקשורה בבירור לנדל"ן ולמילות המפתח או לאזור. קבוצות הימורים, הכנסה מהבית, תוכן למבוגרים או ספאם מקבלות 0. בלי מקפים בטקסט.' },
          { role: 'user', content: `מילות מפתח: ${keywords.join(', ')}\nאזור: ${area || 'לא צוין'}\n\nמועמדים:\n${list}` },
        ],
      }),
      signal: AbortSignal.timeout(45000),
    });
    if (!r.ok) return fallback;
    const j = await r.json();
    const parsed = JSON.parse(String(j?.choices?.[0]?.message?.content ?? '{}'));
    const items = Array.isArray(parsed?.items) ? parsed.items : [];
    const byCode = new Map<string, Judged>(items.filter((x: any) => typeof x?.code === 'string').map((x: any) => [x.code, { code: x.code, title: String(x.title ?? '').slice(0, 80), reason: String(x.reason ?? '').slice(0, 200), score: Math.max(0, Math.min(100, Math.round(Number(x.score) || 0))) }]));
    return candidates.map(c => byCode.get(c.code) ?? fallback.find(f => f.code === c.code)!);
  } catch { return fallback; }
}

Deno.serve(async req => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405);
  const who = await requireCaller(req, ['user']);
  if (who instanceof Response) return who;
  let parsed;
  try { parsed = schema.safeParse(await req.json()); } catch { return json({ error: 'Invalid JSON' }, 400); }
  if (!parsed.success) return json({ error: 'בקשה לא תקינה' }, 400);
  const input = parsed.data;
  const admin = adminClient();
  if (!await canAccessWorkspace(who.userId, input.workspace, admin)) return json({ error: 'אין הרשאה למרחב העבודה הזה' }, 403);
  const since = new Date(Date.now() - 24 * 3600_000).toISOString();
  const countToday = async (kind: 'search' | 'open') => {
    const { count } = await admin.from('wa_group_discovery_log').select('id', { count: 'exact', head: true }).eq('workspace_owner_id', input.workspace).eq('kind', kind).gte('created_at', since);
    return count ?? 0;
  };

  if (input.action === 'search') {
    if (!FIRECRAWL_API_KEY) return json({ error: 'החיפוש באינטרנט לא מוגדר כרגע' }, 503);
    if (await countToday('search') >= DISCOVERY_SEARCHES_PER_DAY) return json({ error: `אפשר עד ${DISCOVERY_SEARCHES_PER_DAY} חיפושים ביום. נסו שוב מחר.` }, 429);
    await admin.from('wa_group_discovery_log').insert({ workspace_owner_id: input.workspace, user_id: who.userId, kind: 'search', detail: { keywords: input.keywords, area: input.area } });
    const hits = (await Promise.all(discoveryQueries(input.keywords, input.area).map(search))).flat();
    const seen = new Set<string>();
    const candidates: Candidate[] = [];
    for (const h of hits) for (const code of extractInviteCodes(`${h.url}\n${h.text}`)) {
      if (seen.has(code)) continue; seen.add(code);
      candidates.push({ code, source_url: h.url.slice(0, 500), source_title: h.title.slice(0, 200), context: contextAround(h.text, code) || h.title });
    }
    // Already decided ones (joined or dismissed) are not suggested again.
    const { data: known } = candidates.length ? await admin.from('wa_group_discoveries').select('invite_code,status').eq('workspace_owner_id', input.workspace).in('invite_code', candidates.map(c => c.code)) : { data: [] };
    const decided = new Set((known ?? []).filter(k => k.status !== 'suggested').map(k => k.invite_code));
    const fresh = candidates.filter(c => !decided.has(c.code)).slice(0, 40);
    const judged = await judge(fresh, input.keywords, input.area);
    const rows = judged.filter(j => j.score >= 30).map(j => { const c = fresh.find(x => x.code === j.code)!; return {
      workspace_owner_id: input.workspace, found_by: who.userId, invite_code: j.code, title: j.title || null, reason: j.reason || null, score: j.score,
      keywords: input.keywords, source_url: c.source_url || null, source_title: c.source_title || null, status: 'suggested', updated_at: new Date().toISOString(),
    }; });
    if (rows.length) {
      const { error } = await admin.from('wa_group_discoveries').upsert(rows, { onConflict: 'workspace_owner_id,invite_code' });
      if (error) return json({ error: 'שמירת ההצעות נכשלה' }, 500);
    }
    return json({ found: candidates.length, suggested: rows.length });
  }

  const { data: row } = await admin.from('wa_group_discoveries').select('id,invite_code,status').eq('id', input.id).eq('workspace_owner_id', input.workspace).maybeSingle();
  if (!row) return json({ error: 'ההצעה לא נמצאה' }, 404);

  if (input.action === 'open') {
    // A few new groups a day keeps the personal number safe.
    if (row.status === 'suggested' && await countToday('open') >= DISCOVERY_OPENS_PER_DAY) return json({ error: `אפשר להצטרף לעד ${DISCOVERY_OPENS_PER_DAY} קבוצות חדשות ביום, כדי לשמור על המספר שלכם. נסו שוב מחר.` }, 429);
    if (row.status === 'suggested') {
      await admin.from('wa_group_discovery_log').insert({ workspace_owner_id: input.workspace, user_id: who.userId, kind: 'open', detail: { id: row.id } });
      await admin.from('wa_group_discoveries').update({ status: 'opened', opened_at: new Date().toISOString(), updated_at: new Date().toISOString() }).eq('id', row.id);
    }
    return json({ url: `https://chat.whatsapp.com/${row.invite_code}` });
  }

  const now = new Date().toISOString();
  await admin.from('wa_group_discoveries').update({ status: input.status, updated_at: now, ...(input.status === 'joined' ? { joined_at: now } : {}) }).eq('id', row.id);
  return json({ ok: true });
});
