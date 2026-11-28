export type MediaVerdict = { logo: boolean; person: boolean; publisher_logo: boolean; branding_name: string | null };

declare const Deno: { env: { get(name: string): string | undefined } };
const SUPABASE_JS = 'https://esm.sh/@supabase/supabase-js@2';
const MODEL = 'google/gemini-3-flash-preview';
const memo = new Map<string, MediaVerdict>();

async function cacheKey(url: string, advertiser: string): Promise<string> {
  const bare = url.split('?')[0].toLowerCase();
  const bytes = new TextEncoder().encode(`${bare}|${advertiser.trim().toLowerCase()}`);
  const hash = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(hash)).map(b => b.toString(16).padStart(2, '0')).join('');
}

async function cacheClient() {
  const url = Deno.env.get('SUPABASE_URL'), key = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!url || !key) return null;
  const { createClient } = await import(/* @vite-ignore */ SUPABASE_JS);
  return createClient(url, key, { auth: { persistSession: false } });
}

const isVerdict = (v: any): v is MediaVerdict => v && typeof v.logo === 'boolean' && typeof v.person === 'boolean' && typeof v.publisher_logo === 'boolean';

/** Inspect branding before gallery cleanup; never infer a license from an image.
 *  Verdicts are cached per (image URL, advertiser) so retries/re-scrapes never pay twice. */
export async function classifyListingMedia(url: string, advertiser: string, apiKey: string): Promise<MediaVerdict | null> {
  const key = await cacheKey(url, advertiser);
  const hit = memo.get(key);
  if (hit) return hit;
  const db = await cacheClient().catch(() => null);
  if (db) {
    const { data } = await db.from('media_vision_cache').select('verdict').eq('cache_key', key).maybeSingle();
    if (data && isVerdict(data.verdict)) { memo.set(key, data.verdict); return data.verdict; }
  }
  const response = await fetch('https://ai.gateway.lovable.dev/v1/chat/completions', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'Lovable-API-Key': apiKey, Authorization: `Bearer ${apiKey}`, 'X-Lovable-AIG-SDK': 'fetch' },
    body: JSON.stringify({
      model: MODEL, temperature: 0, response_format: { type: 'json_object' },
      messages: [{ role: 'user', content: [
        { type: 'text', text: `Classify a real-estate listing image. logo=true for standalone logos, brand cards, business cards or text graphics; not for property photos with a small watermark. person=true when a human is visible. publisher_logo=true ONLY for a standalone office/broker logo whose legible branding matches this original advertiser: ${advertiser || 'unknown (publisher_logo must be false)'}. Exclude platform logos, unrelated brands, portraits and watermarked property photos. branding_name is the exact visible advertiser name or null. Never guess. Return only JSON: {"logo":boolean,"person":boolean,"publisher_logo":boolean,"branding_name":string|null}.` },
        { type: 'image_url', image_url: { url } },
      ] }],
    }),
  });
  if (!response.ok) {
    const error = new Error(`media_vision_failed_${response.status}`) as Error & { status: number };
    error.status = response.status;
    throw error;
  }
  const body = await response.json().catch(() => null);
  const text: string = body?.choices?.[0]?.message?.content ?? '';
  let parsed: any = null;
  try { parsed = JSON.parse(text.replace(/^```(?:json)?|```$/g, '').trim()); } catch { return null; }
  if (!isVerdict(parsed)) return null;
  const verdict: MediaVerdict = { logo: parsed.logo, person: parsed.person, publisher_logo: parsed.publisher_logo, branding_name: typeof parsed.branding_name === 'string' && parsed.branding_name.trim() ? parsed.branding_name : null };
  memo.set(key, verdict);
  if (db) await db.from('media_vision_cache').upsert({ cache_key: key, verdict, model: MODEL }).then(() => {}, () => {});
  return verdict;
}

export function matchesAdvertiser(visible: string | null, names: unknown[]): boolean {
  const normalize = (s: unknown) => typeof s === 'string' ? s.replace(/[^\p{L}\p{N}]/gu, '').toLowerCase() : '';
  const value = normalize(visible);
  return value.length >= 3 && names.some(name => { const expected = normalize(name); return expected.length >= 3 && (value.includes(expected) || expected.includes(value)); });
}