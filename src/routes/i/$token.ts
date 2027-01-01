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
    // His own number is already known: the sign in page opens with it filled, one tap and the login message arrives in WhatsApp.
    try {
      const { data: contact } = await supabaseAdmin.from('broker_whatsapp_contacts').select('whatsapp_phone').eq('broker_id', data.user_id).eq('workspace_owner_id', data.user_id).maybeSingle();
      const digits = String(contact?.whatsapp_phone ?? '').replace(/\D/g, '');
      const local = digits.startsWith('972') ? `0${digits.slice(3)}` : digits;
      if (/^05\d{8}$/.test(local)) location.searchParams.set('phone', local);
    } catch { /* the redirect never waits on the number */ }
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
