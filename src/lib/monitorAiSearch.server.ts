import { z } from 'zod';
import { cleanTerms, FREE_QUERY_JUDGE_PROMPT, FREE_QUERY_TERMS_PROMPT } from './monitorAiSearch';

async function askJson(system: string, user: unknown): Promise<unknown> {
  const { streamChatCompletion } = await import('@lovable.dev/ai-gateway');
  const stream = await streamChatCompletion({ model: 'google/gemini-3.8-flash', messages: [{ role: 'system', content: system }, { role: 'user', content: JSON.stringify(user) }] });
  let output = '';
  for await (const event of stream) if ('choices' in event) for (const choice of event.choices ?? []) if (typeof choice.delta?.content === 'string') output += choice.delta.content;
  return JSON.parse(output.replace(/^```(?:json)?\s*|\s*```$/g, ''));
}

/** Derives the search terms for each free query. A query the AI cannot read falls back to its own words. */
export async function deriveFreeQueryTerms(queries: readonly string[]): Promise<Record<string, string[]>> {
  const out: Record<string, string[]> = {};
  await Promise.all(queries.map(async query => {
    try {
      const parsed = z.object({ terms: z.array(z.unknown()).max(40) }).parse(await askJson(FREE_QUERY_TERMS_PROMPT, { query }));
      out[query] = cleanTerms(parsed.terms);
    } catch (e) { console.error('[monitor-ai] terms failed', e instanceof Error ? e.message : e); }
    if (!out[query]?.length) out[query] = cleanTerms(query.split(/\s+/).filter(word => word.length > 2));
  }));
  return out;
}

/** Keeps only the candidate messages that really answer the free query. On an AI failure all candidates are kept, so nothing is lost. */
export async function judgeFreeQuery(query: string, messages: ReadonlyArray<{ id: string; text: string; at: string | null }>): Promise<Set<string>> {
  if (!messages.length) return new Set();
  const ids = new Set<string>();
  for (let i = 0; i < messages.length; i += 40) {
    const batch = messages.slice(i, i + 40);
    try {
      const parsed = z.object({ ids: z.array(z.string()).max(40) }).parse(await askJson(FREE_QUERY_JUDGE_PROMPT, { query, today: new Date().toISOString().slice(0, 10), messages: batch.map(m => ({ id: m.id, at: m.at, text: m.text.slice(0, 600) })) }));
      const allowed = new Set(batch.map(m => m.id));
      parsed.ids.filter(id => allowed.has(id)).forEach(id => ids.add(id));
    } catch (e) { console.error('[monitor-ai] judge failed', e instanceof Error ? e.message : e); batch.forEach(m => ids.add(m.id)); }
  }
  return ids;
}

type RuleLike = { id: string; keywords: string[]; group_ids: string[]; ai_terms?: unknown };
type MessageLike = { messageId: string; groupId: string; content: string; messageAt: string | null };
export type RuleHit = { rules: Set<string>; keywords: Set<string> };

const termCache = new Map<string, string[]>();
/** Saved terms per free query, or derives the missing ones. */
export async function termsForRules(rules: readonly RuleLike[]): Promise<Record<string, string[]>> {
  const { splitQueries } = await import('./monitorAiSearch');
  const saved: Record<string, string[]> = {};
  for (const rule of rules) {
    const root = rule.ai_terms && typeof rule.ai_terms === 'object' && !Array.isArray(rule.ai_terms) ? rule.ai_terms as Record<string, unknown> : {};
    for (const [query, terms] of Object.entries(root)) if (Array.isArray(terms)) saved[query] = terms.filter((t): t is string => typeof t === 'string');
  }
  for (const [query, terms] of termCache) if (!saved[query]?.length) saved[query] = terms;
  const missing = [...new Set(rules.flatMap(rule => splitQueries(rule.keywords).free))].filter(query => !saved[query]?.length);
  if (!missing.length) return saved;
  const derived = await deriveFreeQueryTerms(missing);
  for (const [query, terms] of Object.entries(derived)) { if (termCache.size > 500) termCache.clear(); termCache.set(query, terms); }
  return { ...saved, ...derived };
}

/** Matches messages to rules: plain keywords by words, free queries by Rita's terms and then by meaning. */
export async function matchMonitorRules(rules: readonly RuleLike[], messages: readonly MessageLike[]): Promise<Map<string, RuleHit>> {
  const { splitQueries, freeQueryCandidates } = await import('./monitorAiSearch');
  const { matchKeywords } = await import('./waGroupMonitorPolicy');
  const terms = await termsForRules(rules);
  const hits = new Map<string, RuleHit>();
  const add = (id: string, rule: string, keyword: string) => { const hit = hits.get(id) ?? { rules: new Set<string>(), keywords: new Set<string>() }; hit.rules.add(rule); hit.keywords.add(keyword); hits.set(id, hit); };
  const candidates = new Map<string, Array<{ rule: string; message: MessageLike }>>();
  for (const rule of rules) {
    const { plain, free } = splitQueries(rule.keywords);
    for (const message of messages) {
      if (rule.group_ids.length && !rule.group_ids.includes(message.groupId)) continue;
      matchKeywords(message.content, plain).forEach(keyword => add(message.messageId, rule.id, keyword));
      for (const query of freeQueryCandidates(message.content, free, terms)) candidates.set(query, [...(candidates.get(query) ?? []), { rule: rule.id, message }]);
    }
  }
  await Promise.all([...candidates].map(async ([query, list]) => {
    const unique = [...new Map(list.map(item => [item.message.messageId, item.message])).values()];
    const relevant = await judgeFreeQuery(query, unique.map(m => ({ id: m.messageId, text: m.content, at: m.messageAt })));
    for (const item of list) if (relevant.has(item.message.messageId)) add(item.message.messageId, item.rule, query);
  }));
  return hits;
}
