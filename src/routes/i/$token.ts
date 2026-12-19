import { createFileRoute } from '@tanstack/react-router';
import { invitationLink, publicSiteOrigin } from '../../../supabase/functions/_shared/importInvitationPolicy';

/** A short public entry that preserves the existing personal invitation and OTP attribution. Every click is recorded in link_clicks. */
export const Route = createFileRoute('/i/$token')({
  server: { handlers: { GET: async ({ params, request }) => {
    const token = params.token;
    if (!/^[0-9a-f-]{36}$/i.test(token)) return new Response('Not found', { status: 404 });
    const { supabaseAdmin } = await import('@/integrations/supabase/client.server');
    const { data, error } = await supabaseAdmin.from('admin_broker_onboarding').select('user_id').eq('invitation_link_token', token).maybeSingle();
    if (error) return new Response('Temporarily unavailable', { status: 503 });
    if (!data) return new Response('Not found', { status: 404 });
    const location = new URL(invitationLink(publicSiteOrigin(), data.user_id, token));
    try {
      const { data: click } = await (supabaseAdmin.from as any)('link_clicks').insert({ user_id: data.user_id, source: 'broker_invitation', user_agent: request.headers.get('user-agent')?.slice(0, 300) ?? null }).select('id').single();
      if (click?.id) location.searchParams.set('lc', String(click.id));
    } catch { /* the redirect never waits on tracking */ }
    return new Response(null, { status: 302, headers: {
      Location: location.toString(),
      'Cache-Control': 'no-store',
      'X-Robots-Tag': 'noindex, nofollow',
    } });
  } } },
});
