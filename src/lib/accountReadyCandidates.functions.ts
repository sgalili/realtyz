import { createServerFn } from '@tanstack/react-start';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';
import { outreachReply, isBrokerAutoReply } from './brokerOutreachPolicy';
import { isDeclineText, isRemovalRequestText } from '../../supabase/functions/_shared/waOptOut';

export type AccountReadyCandidate = { broker_id: string; full_name: string | null; reply: string; last_activity: string; real_yes: boolean };

// What a business greeting or "back soon" line looks like, when the reply time is unknown.
const AUTO_LIKE = /(הגעת[םן]? (ל|א)|השאירו הודעה|אחזור|שפנית|שפניתם|שיצרת|קיבלתי את פנייתך|נעים מאוד|שמי |מתווך בעל|ברוכים הבאים|ברוך הבא|איך אפשר לעזור|wa\.me\/|https?:\/\/)/;
const NO_LIKE = /^(לא\b|לא ממש|פחות|אין צורך|לא רלוונטי)/;
const YES_LIKE = /^(כן|בכיף|בטח|אשמח|למה לא|יאללה|סבבה|מעוניין|מעוניינת)|\bכן\b|בשמחה/;
const isYes = (t: string) => outreachReply(t) === 'positive' || (t.length <= 40 && YES_LIKE.test(t));

const STOP = ['first_otp_login', 'opt_out', 'removal_confirmed', 'decline_farewell_sent', 'login_link_declined', 'account_ready_sent'];

/** Who never signed in after answering the invitation, by what they actually wrote. An automatic reply ("תודה שיצרת קשר")
 *  is never a yes and is left out; a clear yes is marked real_yes, and any other human reply is listed for the Super Admin to decide. */
export const accountReadyCandidates = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<AccountReadyCandidate[]> => {
    const { data: isAdmin, error: roleError } = await context.supabase.rpc('has_role', { _user_id: context.userId, _role: 'super_admin' });
    if (roleError || !isAdmin) throw new Error('Forbidden');
    const { supabaseAdmin: admin } = await import('@/integrations/supabase/client.server');
    const { data: journeys, error } = await admin.from('broker_outreach_journeys').select('broker_id').not('interested_at', 'is', null).is('first_otp_login_at', null).is('opted_out_at', null).eq('enabled', true).limit(2000);
    if (error) throw error;
    const ids = (journeys ?? []).map(j => j.broker_id as string);
    if (!ids.length) return [];
    const events: { broker_id: string; kind: string; detail: unknown; created_at: string }[] = [];
    // Only the kinds this list needs, in small batches and pages, so no reply is cut off by the 1000 rows limit.
    for (let i = 0; i < ids.length; i += 50) {
      for (let from = 0; ; from += 1000) {
        const { data, error: evError } = await admin.from('broker_outreach_events').select('broker_id,kind,detail,created_at')
          .in('broker_id', ids.slice(i, i + 50)).in('kind', ['positive_reply', ...STOP]).order('created_at').range(from, from + 999);
        if (evError) throw evError;
        events.push(...((data ?? []) as typeof events));
        if ((data ?? []).length < 1000) break;
      }
    }
    const byBroker = new Map<string, typeof events>();
    for (const e of events) byBroker.set(e.broker_id, [...(byBroker.get(e.broker_id) ?? []), e]);
    const picked: { id: string; reply: string; at: string; real: boolean }[] = [];
    for (const [id, list] of byBroker) {
      if (list.some(e => STOP.includes(e.kind))) continue;
      const replies = list.filter(e => e.kind === 'positive_reply')
        .map(e => ({ text: String((e.detail as Record<string, unknown> | null)?.['text'] ?? '').trim(), at: e.created_at }))
        .filter(r => r.text && !isBrokerAutoReply(r.text, null) && !AUTO_LIKE.test(r.text));
      if (!replies.length) continue;
      if (replies.some(r => isDeclineText(r.text) || isRemovalRequestText(r.text) || NO_LIKE.test(r.text))) continue;
      const yes = replies.find(r => isYes(r.text));
      const last = list.reduce((m, e) => e.created_at > m ? e.created_at : m, '');
      // The 23 hours wait keeps a fresh "yes" in its own live conversation first.
      if (Date.parse(last) > Date.now() - 23 * 3600_000) continue;
      picked.push({ id, reply: (yes ?? replies[replies.length - 1]!).text.slice(0, 80), at: last, real: !!yes });
    }
    if (!picked.length) return [];
    const { data: profiles, error: pError } = await admin.from('profiles').select('id,full_name').in('id', picked.map(p => p.id));
    if (pError) throw pError;
    const names = new Map((profiles ?? []).map(p => [p.id as string, (p.full_name as string | null) ?? null]));
    return picked.map(p => ({ broker_id: p.id, full_name: names.get(p.id) ?? null, reply: p.reply, last_activity: p.at, real_yes: p.real }))
      .sort((a, b) => Number(b.real_yes) - Number(a.real_yes) || b.last_activity.localeCompare(a.last_activity));
  });
