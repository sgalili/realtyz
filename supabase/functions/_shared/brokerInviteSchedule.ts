// Invitation stack: who may receive a first invitation, and evenly spaced send times inside a chosen window.
import { brokerInvitationPhone } from './brokerInvitationTemplate.ts';

type Admin = any;
export type InviteWindow = { start: string; end: string; count: number };

const realEmail = (e?: string | null) => !!e && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e) && !e.endsWith('.invalid');

/** Re-checks every rule on the server: still waiting, never signed in, not already queued, property count and a saved contact. Keeps the given order. */
export async function eligibleInviteIds(admin: Admin, channel: 'whatsapp' | 'email', ids: string[]): Promise<string[] | null> {
  if (!ids.length) return [];
  const [{ data: onb, error: oe }, { data: active, error: ae }, { data: inv, error: ie }] = await Promise.all([
    admin.from('admin_broker_onboarding').select('user_id,first_invitation_at,first_login_at,email_invited_at,email_consent_at,email_unsubscribed_at,invitation_message_id').in('user_id', ids).not('import_source', 'is', null),
    admin.from('broker_invite_queue').select('broker_id').in('broker_id', ids).eq('channel', channel).neq('status', 'returned'),
    admin.rpc('imported_account_inventory_counts', { owner_ids: ids }),
  ]);
  if (oe || ae || ie) return null;
  const taken = new Set((active ?? []).map((r: any) => r.broker_id));
  const drafts = new Map(((inv ?? []) as any[]).map(r => [r.user_id, Number(r.drafts ?? 0)]));
  let ok = ((onb ?? []) as any[]).filter(r => !r.first_invitation_at && !r.email_invited_at && !r.invitation_message_id && !r.first_login_at && !taken.has(r.user_id));
  if (channel === 'whatsapp') {
    const targetIds = ok.map(r => r.user_id);
    if (targetIds.length) {
      const [{ data: wa, error: we }, { data: profiles, error: pe }] = await Promise.all([
        admin.from('broker_whatsapp_contacts').select('broker_id,whatsapp_phone').in('broker_id', targetIds),
        admin.from('profiles').select('id,phone').in('id', targetIds),
      ]);
      if (we || pe) return null;
      const personal = new Map(((wa ?? []) as any[]).map(r => [r.broker_id, r.whatsapp_phone]));
      const has = new Set(((profiles ?? []) as any[]).filter(p => brokerInvitationPhone(personal.get(p.id) ?? null, p.phone) !== null).map(p => p.id));
      ok = ok.filter(r => (drafts.get(r.user_id) ?? 0) > 1 && has.has(r.user_id));
    }
  } else {
    const { data: pr, error: pe } = ok.length ? await admin.from('profiles').select('id,email').in('id', ok.map(r => r.user_id)) : { data: [], error: null };
    if (pe) return null;
    const mail = new Set(((pr ?? []) as any[]).filter(p => realEmail(p.email)).map(p => p.id));
    ok = ok.filter(r => (drafts.get(r.user_id) ?? 0) >= 1 && mail.has(r.user_id) && !r.email_invited_at && !!r.email_consent_at && !r.email_unsubscribed_at);
  }
  const allowed = new Set(ok.map(r => r.user_id));
  return ids.filter(id => allowed.has(id));
}

/** Waiting accounts not yet invited or queued, for a recurring schedule (oldest imports first). */
export async function inviteCandidatePool(admin: Admin, channel: 'whatsapp' | 'email', want: number): Promise<string[] | null> {
  const picked: string[] = [];
  for (let page = 0; page < 20 && picked.length < want; page++) {
    const { data, error } = await admin.from('admin_broker_onboarding').select('user_id')
      .not('import_source', 'is', null).is('first_invitation_at', null).is('email_invited_at', null).is('invitation_message_id', null).is('first_login_at', null)
      .order('created_at', { ascending: true }).range(page * 300, page * 300 + 299);
    if (error) return null;
    const ids = ((data ?? []) as any[]).map(r => r.user_id).filter(id => !picked.includes(id));
    if (!ids.length) break;
    const ok = await eligibleInviteIds(admin, channel, ids);
    if (!ok) return null;
    picked.push(...ok.slice(0, want - picked.length));
  }
  return picked;
}

/** Equal gaps: n sends from start to end, the first at the start, the last one gap before the end. */
export function spacedTimes(start: Date, end: Date, n: number): Date[] {
  const span = Math.max(0, end.getTime() - start.getTime());
  return Array.from({ length: n }, (_, i) => new Date(start.getTime() + Math.floor((span * i) / Math.max(1, n))));
}

/** Fills the windows in order with the given ids; returns rows with their send time. */
export function assignWindows(ids: string[], windows: InviteWindow[]): { broker_id: string; send_after: string }[] {
  const out: { broker_id: string; send_after: string }[] = [];
  let k = 0;
  for (const w of windows) {
    const take = ids.slice(k, k + w.count); k += take.length;
    spacedTimes(new Date(w.start), new Date(w.end), take.length).forEach((t, i) => out.push({ broker_id: take[i], send_after: t.toISOString() }));
  }
  return out;
}

/** Israel wall clock (date and minutes after midnight) to a real moment. */
export function israelMoment(day: string, minutes: number): Date {
  const [y, m, d] = day.split('-').map(Number);
  const guess = new Date(Date.UTC(y, m - 1, d, Math.floor(minutes / 60), minutes % 60));
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Jerusalem', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false }).formatToParts(guess).map(p => [p.type, p.value]));
  const shown = Date.UTC(Number(parts.year), Number(parts.month) - 1, Number(parts.day), Number(parts.hour) % 24, Number(parts.minute));
  return new Date(guess.getTime() - (shown - guess.getTime()));
}

/** Today's date, weekday (0 Sunday) and minutes after midnight, in Israel. */
export function israelNow(at = new Date()) {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Jerusalem', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', weekday: 'short', hour12: false }).formatToParts(at).map(p => [p.type, p.value]));
  return { day: `${parts.year}-${parts.month}-${parts.day}`, weekday: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(parts.weekday), minutes: (Number(parts.hour) % 24) * 60 + Number(parts.minute) };
}
