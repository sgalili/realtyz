// Sign-in for the automated broker tester only. Login in the app is by SMS code, which a scheduled
// browser test cannot read, so the tester asks this function for a session of one fixed test account.
// It requires the TESTER_SESSION_SECRET header (Supabase Secrets and GitHub Secrets only) and signs in
// only the phone in TESTER_PHONE. Without both secrets it is disabled.
import { corsHeaders } from 'npm:@supabase/supabase-js@2/cors';
import { adminClient, safeEqual } from '../_shared/authz.ts';
import { verifiedPhoneSession } from '../_shared/phoneSession.ts';

const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return json({ error: 'method' }, 405);
  const secret = Deno.env.get('TESTER_SESSION_SECRET') ?? '';
  const phone = (Deno.env.get('TESTER_PHONE') ?? '').replace(/\D/g, '');
  if (secret.length < 32 || !/^9725\d{8}$/.test(phone)) return json({ error: 'disabled' }, 404);
  if (!safeEqual(req.headers.get('x-tester-secret') ?? '', secret)) return json({ error: 'unauthorized' }, 401);
  try {
    const session = await verifiedPhoneSession(adminClient(), null, phone, 'automated_tester');
    console.info('[tester-session] issued');
    return json({ token_hash: session.token_hash });
  } catch (e) {
    console.error('[tester-session] failed', e instanceof Error ? e.message : 'unknown');
    return json({ error: 'session_failed' }, 500);
  }
});
