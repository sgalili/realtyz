import { createServerFn } from '@tanstack/react-start';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';
import { isBrokerAutoReply } from './brokerOutreachPolicy';

// Business greetings and link cards that come back on their own, never a person answering.
const AUTO_LIKE = /https?:|www\.|\.co(\.il)?\b|לחצו על הקישור|מוזמנים להיכנס|יצ(י)?רת (ה)?קשר|שפנית|השאירו הודעה|אחזור אלי|נעים מאוד|ברוכים הבאים/;

export type LoginReminderCandidate = { broker_id: string; full_name: string | null; last_text: string; closes_at: string };

async function requireSuperAdmin(context: { supabase: any; userId: string }) {
  const { data, error } = await context.supabase.rpc('has_role', { _user_id: context.userId, _role: 'super_admin' });
  if (error || !data) throw new Error('Forbidden');
}

/** Brokers who got the login button and never signed in, whose last message to us (a person, not an automatic reply)
 *  is under 23 hours old, so a free WhatsApp reminder is still allowed. Nothing is sent from here. */
export const loginReminderCandidates = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<LoginReminderCandidate[]> => {
    await requireSuperAdmin(context);
    const { supabaseAdmin: admin } = await import('@/integrations/supabase/client.server');
    const { data: journeys, error } = await admin.from('broker_outreach_journeys').select('broker_id').is('first_otp_login_at', null).is('opted_out_at', null).eq('enabled', true).not('interested_at', 'is', null).limit(2000);
    if (error) throw error;
    const ids = (journeys ?? []).map(j => j.broker_id as string);
    const out: LoginReminderCandidate[] = [];
    for (let i = 0; i < ids.length; i += 100) {
      const chunk = ids.slice(i, i + 100);
      const { data: events } = await admin.from('broker_outreach_events').select('broker_id,kind').in('broker_id', chunk).in('kind', ['login_link_accepted', 'login_link_reminder_sent', 'opt_out', 'decline_farewell_sent', 'login_link_declined', 'first_otp_login']);
      const kinds = new Map<string, Set<string>>();
      for (const e of events ?? []) kinds.set(e.broker_id as string, (kinds.get(e.broker_id as string) ?? new Set()).add(e.kind as string));
      const ready = chunk.filter(id => { const k = kinds.get(id); return !!k?.has('login_link_accepted') && !['login_link_reminder_sent', 'opt_out', 'decline_farewell_sent', 'login_link_declined', 'first_otp_login'].some(s => k.has(s)); });
      if (!ready.length) continue;
      const { data: contacts } = await admin.from('broker_whatsapp_contacts').select('broker_id,whatsapp_phone,workspace_owner_id').in('broker_id', ready);
      for (const c of (contacts ?? []).filter(c => c.workspace_owner_id === c.broker_id && c.whatsapp_phone)) {
        const { data: last } = await admin.from('visitor_whatsapp_messages').select('content,created_at').eq('phone', c.whatsapp_phone as string).order('created_at', { ascending: false }).limit(1).maybeSingle();
        if (!last || Date.parse(last.created_at) < Date.now() - 23 * 3600_000) continue;
        const text = String(last.content ?? '').trim();
        if (!text || isBrokerAutoReply(text, null) || AUTO_LIKE.test(text)) continue;
        out.push({ broker_id: c.broker_id as string, full_name: null, last_text: text.slice(0, 80), closes_at: new Date(Date.parse(last.created_at) + 23 * 3600_000).toISOString() });
      }
    }
    if (!out.length) return [];
    const { data: profiles } = await admin.from('profiles').select('id,full_name').in('id', out.map(o => o.broker_id));
    const names = new Map((profiles ?? []).map(p => [p.id as string, (p.full_name as string | null) ?? null]));
    return out.map(o => ({ ...o, full_name: names.get(o.broker_id) ?? null })).sort((a, b) => a.closes_at.localeCompare(b.closes_at));
  });

/** Sends the one login reminder to the brokers the Super Admin checked; each is checked again right before sending. */
export const sendLoginReminders = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth])
  .inputValidator((input: { ids: string[] }) => ({ ids: (Array.isArray(input?.ids) ? input.ids : []).filter(id => /^[0-9a-f-]{36}$/i.test(id)).slice(0, 50) }))
  .handler(async ({ context, data }) => {
    await requireSuperAdmin(context);
    const { supabaseAdmin: admin } = await import('@/integrations/supabase/client.server');
    const { sendBrokerLoginReminder } = await import('./brokerOutreach.server');
    let sent = 0; const skipped: string[] = [];
    for (const id of data.ids) {
      const { data: j } = await admin.from('broker_outreach_journeys').select('created_by').eq('broker_id', id).maybeSingle();
      if (!j?.created_by) { skipped.push('no_sender'); continue; }
      try { const r = await sendBrokerLoginReminder(admin, id, j.created_by); if (r.sent) sent++; else skipped.push(r.status); }
      catch (e) { console.error('[login-reminder] send', e instanceof Error ? e.message : e); skipped.push('failed'); }
    }
    return { sent, skipped: skipped.length };
  });

export type ClickFollowupCandidate = { broker_id: string; full_name: string | null; clicked_at: string; clicks: number; ready_at: string | null };

/** Brokers who opened their login link in the last 14 days and never signed in: who may get one short help message.
 *  ready_at is set when another message from us went out in the last 20 hours; they wait until then. Nothing is sent from here. */
export const clickFollowupCandidates = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<ClickFollowupCandidate[]> => {
    await requireSuperAdmin(context);
    const { supabaseAdmin: admin } = await import('@/integrations/supabase/client.server');
    const since = new Date(Date.now() - 14 * 24 * 3600_000).toISOString();
    const { data: clicks, error } = await admin.from('link_clicks').select('user_id,clicked_at').not('user_id', 'is', null).gte('clicked_at', since).in('source', ['broker_invitation', 'nudge_login']).order('clicked_at', { ascending: false }).limit(5000);
    if (error) throw error;
    const byUser = new Map<string, { at: string; n: number }>();
    for (const c of clicks ?? []) { const u = c.user_id as string; const cur = byUser.get(u); if (cur) cur.n++; else byUser.set(u, { at: c.clicked_at as string, n: 1 }); }
    const ids = [...byUser.keys()];
    const out: ClickFollowupCandidate[] = [];
    const recentCut = Date.now() - 20 * 3600_000;
    for (let i = 0; i < ids.length; i += 100) {
      const chunk = ids.slice(i, i + 100);
      const [{ data: journeys }, { data: events }, { data: profiles }] = await Promise.all([
        admin.from('broker_outreach_journeys').select('broker_id,first_otp_login_at,opted_out_at').in('broker_id', chunk),
        admin.from('broker_outreach_events').select('broker_id,kind,created_at').in('broker_id', chunk).in('kind', ['click_followup_sent', 'first_otp_login', 'opt_out', 'decline_farewell_sent', 'login_link_declined', 'account_ready_sent', 'login_link_reminder_sent', 'day2_value_sent', 'login_link_accepted']),
        admin.from('profiles').select('id,full_name,last_sign_in_at').in('id', chunk),
      ]);
      const journey = new Map((journeys ?? []).map(j => [j.broker_id as string, j]));
      const profile = new Map((profiles ?? []).map(p => [p.id as string, p]));
      for (const id of chunk) {
        const j = journey.get(id);
        if (!j || j.first_otp_login_at || j.opted_out_at || (profile.get(id) as { last_sign_in_at?: string | null } | undefined)?.last_sign_in_at) continue;
        const mine = (events ?? []).filter(e => e.broker_id === id);
        if (mine.some(e => ['click_followup_sent', 'first_otp_login', 'opt_out', 'decline_farewell_sent', 'login_link_declined'].includes(e.kind as string))) continue;
        const lastOut = mine.map(e => Date.parse(e.created_at as string)).filter(t => t >= recentCut).sort((a, b) => b - a)[0];
        out.push({ broker_id: id, full_name: (profile.get(id)?.full_name as string | null) ?? null, clicked_at: byUser.get(id)!.at, clicks: byUser.get(id)!.n, ready_at: lastOut ? new Date(lastOut + 20 * 3600_000).toISOString() : null });
      }
    }
    return out.sort((a, b) => (a.ready_at ? 1 : 0) - (b.ready_at ? 1 : 0) || b.clicked_at.localeCompare(a.clicked_at));
  });
