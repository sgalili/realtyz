// Serves any shared image with the TORAFF watermark: GET ?src=<image url> redirects to a cached watermarked copy
// in the public media-library bucket, folder wm. Images already watermarked at upload (name contains "-wm.") pass through.
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.4';
import { safeFetch, readCapped } from '../_shared/safeFetch.ts';
import { watermarkImageBytes } from '../_shared/imageWatermark.ts';
import { reportDeployed } from '../_shared/deployMark.ts';
reportDeployed('watermark-image', '2026-12-27b');

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!;
const SERVICE_ROLE = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const BUCKET = 'media-library';
const FOLDER = 'wm';

async function sha256(text: string) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(digest)].map(b => b.toString(16).padStart(2, '0')).join('');
}
const redirect = (to: string) => new Response(null, { status: 302, headers: { Location: to, 'Cache-Control': 'public, max-age=86400', 'Access-Control-Allow-Origin': '*' } });

Deno.serve(async req => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: { 'Access-Control-Allow-Origin': '*' } });
  const src = new URL(req.url).searchParams.get('src')?.trim() ?? '';
  if (!/^https:\/\//i.test(src) || src.length > 2000) return new Response('bad_src', { status: 400 });
  if (/-wm\.[a-z0-9]{2,5}(\?|$)/i.test(src) || src.includes(`/object/public/${BUCKET}/${FOLDER}/`)) return redirect(src);
  const admin = createClient(SUPABASE_URL, SERVICE_ROLE);
  const key = `${(await sha256(src)).slice(0, 40)}`;
  const { data: existing } = await admin.storage.from(BUCKET).list(FOLDER, { search: key, limit: 1 });
  const hit = existing?.find(file => file.name.startsWith(key));
  if (hit) return redirect(admin.storage.from(BUCKET).getPublicUrl(`${FOLDER}/${hit.name}`).data.publicUrl);
  try {
    const res = await safeFetch(src, { headers: { Accept: 'image/jpeg,image/png;q=0.9,image/*;q=0.5', 'User-Agent': 'Mozilla/5.0 TORAFF' }, maxRedirects: 3, timeoutMs: 15_000 });
    if (!res.ok) return redirect(src);
    const bytes = await readCapped(res, 15 * 1024 * 1024);
    const marked = await watermarkImageBytes(bytes);
    if (!marked) return redirect(src);
    const name = `${FOLDER}/${key}-wm.${marked.mime === 'image/png' ? 'png' : 'jpg'}`;
    const { error } = await admin.storage.from(BUCKET).upload(name, marked.bytes, { contentType: marked.mime, upsert: true, cacheControl: '31536000' });
    if (error) return redirect(src);
    return redirect(admin.storage.from(BUCKET).getPublicUrl(name).data.publicUrl);
  } catch {
    return redirect(src);
  }
});
