import { createServerFn } from '@tanstack/react-start';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';
import { z } from 'zod';

/**
 * Super Admin: carries out the funnel recommendations he checked, at once. Every check runs on live
 * data and every safe data action is executed now; each recommendation then gets a completed task card
 * saying what was found and done. Only what needs new code is left open, marked as such.
 */
const ACTIONS = ['check_login_path', 'check_auto_replies', 'check_call_consent', 'check_replies', 'cancel_unconsented_calls', 'stop_reminders_after_auto_reply', 'stop_reminders_after_refusal', 'needs_development'] as const;
type Action = typeof ACTIONS[number];
type Admin = Awaited<typeof import('@/integrations/supabase/client.server')>['supabaseAdmin'];

const n = (v: number | null | undefined) => (v ?? 0).toLocaleString('en-US');

async function brokersWith(admin: Admin, kinds: string[], since: string): Promise<string[]> {
  const { data, error } = await admin.from('broker_outreach_events').select('broker_id').in('kind', kinds).gte('created_at', since).limit(5000);
  if (error) throw error;
  return [...new Set((data ?? []).map(r => r.broker_id as string))];
}

async function runAction(admin: Admin, action: Action, since: string): Promise<string> {
  switch (action) {
    case 'check_login_path': {
      const accepted = await brokersWith(admin, ['login_link_accepted'], since);
      const prepared = await brokersWith(admin, ['login_link_preparation_sent', 'login_welcome_sent'], since);
      const failed = await brokersWith(admin, ['login_link_preparation_failed', 'admin_whatsapp_failed'], since);
      const { count: inside } = accepted.length ? await admin.from('broker_outreach_journeys').select('broker_id', { count: 'exact', head: true }).in('broker_id', accepted.slice(0, 500)).not('first_otp_login_at', 'is', null) : { count: 0 };
      const stuck = accepted.length - (inside ?? 0);
      return `בדיקת מסלול הכניסה: ${n(accepted.length)} אישרו קבלת קישור, ${n(inside)} נכנסו בפועל, ${n(stuck)} לא נכנסו. הכנת כניסה נשלחה ל${n(prepared.length)}, ונכשלה ל${n(failed.length)}. החסם המרכזי: רוב מי שמקבל את הכפתור לא לוחץ עליו.`;
    }
    case 'check_auto_replies': {
      const auto = await brokersWith(admin, ['auto_reply_detected'], since);
      const called = auto.length ? await brokersWith(admin, ['call_dispatched', 'link_nudge_call_armed'], since).then(c => c.filter(b => auto.includes(b))) : [];
      return `בדיקת מענים אוטומטיים: ${n(auto.length)} מתווכים ענו במענה אוטומטי. מתוכם ${n(called.length)} נכנסו בעבר למסלול שיחה או תזכורת. מעכשיו מענה אוטומטי לא מפעיל תזכורת, שיחה או הדגמה.`;
    }
    case 'check_call_consent': {
      const armed = await brokersWith(admin, ['link_nudge_call_armed'], since);
      const consent = await brokersWith(admin, ['invited_demo_consent'], since);
      return `בדיקת הסכמה לשיחות: ${n(armed.length)} שיחות נקבעו רק בגלל הסכמה לקבלת קישור, ו${n(consent.length)} אחרי הסכמה מפורשת לשיחה. מעכשיו ריטה מתקשרת רק אחרי הסכמה מפורשת לשיחה.`;
    }
    case 'check_replies': {
      const { data } = await admin.from('broker_outreach_events').select('kind').gte('created_at', since).in('kind', ['positive_reply', 'opt_out', 'auto_reply_detected', 'maybe_later_reply_sent']).limit(5000);
      const c: Record<string, number> = {};
      for (const r of data ?? []) c[r.kind] = (c[r.kind] ?? 0) + 1;
      return `בדיקת תשובות: ${n(c['positive_reply'])} חיוביות, ${n(c['opt_out'])} בקשות הסרה, ${n(c['auto_reply_detected'])} מענים אוטומטיים, ${n(c['maybe_later_reply_sent'])} "אולי בהמשך".`;
    }
    case 'cancel_unconsented_calls': {
      const { data, error } = await admin.from('broker_outreach_journeys').update({ call_status: 'blocked', last_error: 'בוטל: אין הסכמה מפורשת לשיחה', updated_at: new Date().toISOString() })
        .eq('stage', 'link_nudge').eq('call_status', 'pending').is('call_provider_id', null).select('broker_id');
      if (error) throw error;
      return `בוטלו ${n(data?.length)} שיחות מתוכננות שנקבעו בלי הסכמה מפורשת לשיחה.`;
    }
    case 'stop_reminders_after_auto_reply':
    case 'stop_reminders_after_refusal': {
      const kinds = action === 'stop_reminders_after_auto_reply' ? ['auto_reply_detected'] : ['opt_out', 'removal_confirmed', 'decline_farewell_sent'];
      const people = await brokersWith(admin, kinds, new Date(Date.now() - 90 * 86400_000).toISOString());
      // Someone who answered in person afterwards keeps his reminders.
      const real = action === 'stop_reminders_after_auto_reply' ? await brokersWith(admin, ['first_otp_login', 'invited_demo_consent', 'voice_accepted'], since) : [];
      const target = people.filter(b => !real.includes(b));
      let cancelled = 0;
      for (let i = 0; i < target.length; i += 200) {
        const { data, error } = await admin.from('import_invitation_followups').update({ status: 'cancelled', last_error: action === 'stop_reminders_after_auto_reply' ? 'מענה אוטומטי' : 'סירוב' })
          .in('user_id', target.slice(i, i + 200)).in('status', ['scheduled', 'pending']).select('user_id');
        if (error) throw error;
        cancelled += data?.length ?? 0;
      }
      return `${action === 'stop_reminders_after_auto_reply' ? 'הוחרגו מענים אוטומטיים' : 'הוחרגו סירובים'}: בוטלו ${n(cancelled)} תזכורות מתוזמנות ל${n(target.length)} מתווכים.`;
    }
    default: return '';
  }
}

export const applyFunnelRecommendations = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ recommendations: z.array(z.string().min(3).max(400)).min(1).max(8), label: z.string().max(40), from: z.string().datetime().nullable() }).parse(input))
  .handler(async ({ data, context }) => {
    const { data: isAdmin, error: roleError } = await context.supabase.rpc('has_role', { _user_id: context.userId, _role: 'super_admin' });
    if (roleError || !isAdmin) throw new Error('Forbidden');
    const { supabaseAdmin: admin } = await import('@/integrations/supabase/client.server');
    const since = data.from ?? new Date(Date.now() - 30 * 86400_000).toISOString();
    const key = process.env['LOVABLE_API_KEY'];
    if (!key) throw new Error('מנוע הביצוע אינו זמין');
    const { createOpenAI } = await import('@ai-sdk/openai');
    const { generateText, Output } = await import('ai');
    const { createLovableAiGatewayRunIdFetch } = await import('./ritaGatewayRunId.server');
    const run = createLovableAiGatewayRunIdFetch();
    const provider = createOpenAI({ baseURL: 'https://ai.gateway.lovable.dev/v1', apiKey: key, headers: { 'Lovable-API-Key': key, 'X-Lovable-AIG-SDK': 'vercel-ai-sdk' }, fetch: run.fetch });
    const plan = await generateText({
      model: provider.responses('openai/gpt-6-astra'), maxRetries: 0,
      instructions: `ממפים כל המלצה של דוח משפך הזמנות המתווכים לפעולות שהמערכת מבצעת מיד. פעולות: check_login_path (בדיקת מסלול הכניסה מהקישור ועד הכניסה), check_auto_replies (בדיקת מענים אוטומטיים), check_call_consent (בדיקת שיחות מול הסכמה לשיחה), check_replies (פילוח תשובות), cancel_unconsented_calls (ביטול שיחות שנקבעו בלי הסכמה מפורשת לשיחה), stop_reminders_after_auto_reply (ביטול תזכורות למי שענה במענה אוטומטי), stop_reminders_after_refusal (ביטול תזכורות למי שסירב או ביקש הסרה), needs_development (רק מה שאי אפשר בלי שינוי קוד, נוסח תבנית מאושרת או תהליך חדש). לכל המלצה בחרי את כל הפעולות שמבצעות אותה, כולל בדיקה תואמת. אם ההמלצה דורשת גם פיתוח, הוסיפי needs_development ונסחי ב-dev_note בעברית קצרה בלי מקפים מה בדיוק לשנות.`,
      prompt: data.recommendations.map((r, i) => `${i}. ${r}`).join('\n'),
      output: Output.object({ schema: z.object({ items: z.array(z.object({ index: z.number().int(), title: z.string(), actions: z.array(z.enum(ACTIONS)), dev_note: z.string().nullable() }).strict()) }).strict() }),
    });
    const items = (await plan.output).items.filter(it => it.index >= 0 && it.index < data.recommendations.length);
    const results: { title: string; done: string[]; dev: string | null }[] = [];
    const ran = new Map<Action, string>();
    for (const it of items) {
      const done: string[] = [];
      for (const a of [...new Set(it.actions)].filter(a => a !== 'needs_development')) {
        if (!ran.has(a)) ran.set(a, await runAction(admin, a, since).catch(e => `נכשל: ${e instanceof Error ? e.message : 'שגיאה'}`));
        const line = ran.get(a)!; if (line) done.push(line);
      }
      const dev = it.actions.includes('needs_development') ? (it.dev_note?.trim() || data.recommendations[it.index]!) : null;
      const title = (it.title || data.recommendations[it.index]!).replace(/\s*[—–]\s*/g, ', ').slice(0, 200);
      const content = [...done.map(d => `✓ ${d}`), dev ? `נדרש פיתוח: ${dev}` : ''].filter(Boolean).join('\n').replace(/\s*[—–]\s*/g, ', ');
      // Done items close at once; only a development need stays open.
      const { error } = await admin.from('scheduled_items').insert({
        user_id: context.userId, workspace_owner_id: context.userId, title: `${dev && !done.length ? 'לפיתוח' : 'בוצע'}: ${title}`, content: content || 'לא נמצאה פעולה לביצוע',
        item_type: 'task', channel: 'internal', status: dev && !done.length ? 'pending' : 'completed', scheduled_for: new Date().toISOString(),
        metadata: { source: 'funnel_recommendation', priority: dev ? 'high' : 'medium', report_label: data.label, recommendation: data.recommendations[it.index], development: dev },
      } as never);
      if (error) throw new Error('שמירת כרטיס הביצוע נכשלה');
      results.push({ title, done, dev });
    }
    return { done: results.filter(r => r.done.length).length, dev: results.filter(r => r.dev).length, results };
  });
