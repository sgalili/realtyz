import { createFileRoute } from '@tanstack/react-router';
import { invitationLink, publicSiteOrigin } from '../../../supabase/functions/_shared/importInvitationPolicy';

/** A short public entry that preserves the existing personal invitation and OTP attribution. */
export const Route = createFileRoute('/i/$token')({
  server: { handlers: { GET: async ({ params }) => {
    const token = params.token;
    if (!/^[0-9a-f-]{36}$/i.test(token)) return new Response('Not found', { status: 404 });
    const { supabaseAdmin } = await import('@/integrations/supabase/client.server');
    const { data, error } = await supabaseAdmin.from('admin_broker_onboarding').select('user_id').eq('invitation_link_token', token).maybeSingle();
    if (error) return new Response('Temporarily unavailable', { status: 503 });
    if (!data) return new Response('Not found', { status: 404 });
    return new Response(null, { status: 302, headers: {
      Location: invitationLink(publicSiteOrigin(), data.user_id, token),
      'Cache-Control': 'no-store',
      'X-Robots-Tag': 'noindex, nofollow',
    } });
  } } },
});
