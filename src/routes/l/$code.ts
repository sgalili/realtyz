import { createFileRoute } from '@tanstack/react-router';
import { SITE_ORIGIN } from '../../../supabase/functions/_shared/trackedLink';

/** toraff.co.il/l/<code>: records the click, then redirects to the link's target with the click id for the sign in that follows. */
export const Route = createFileRoute('/l/$code')({
  server: { handlers: { GET: async ({ params, request }) => {
    const headers = { 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex, nofollow' };
    const fallback = new Response(null, { status: 302, headers: { ...headers, Location: `${SITE_ORIGIN}/auth` } });
    // A readable label may follow the code (toraff.co.il/l/ab12cd-חיפוש-ללקוח); only the code counts.
    const code = String(params.code ?? '').split('-')[0]!.toLowerCase();
    if (!/^[0-9a-z]{6,16}$/.test(code)) return fallback;
    try {
      const { supabaseAdmin } = await import('@/integrations/supabase/client.server');
      const { data, error } = await (supabaseAdmin.rpc as any)('record_link_click', { _code: code, _ua: request.headers.get('user-agent')?.slice(0, 300) ?? null });
      const hit = data as { target?: string; click_id?: string } | null;
      if (error || !hit?.target) return fallback;
      const target = new URL(hit.target);
      if (target.origin !== SITE_ORIGIN) return fallback;
      if (hit.click_id) target.searchParams.set('lc', hit.click_id);
      return new Response(null, { status: 302, headers: { ...headers, Location: target.toString() } });
    } catch { return fallback; }
  } } },
});
