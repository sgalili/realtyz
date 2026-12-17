import { useEffect, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ChevronDown, Home, MessageCircle } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/hooks/useAuth';
import { markSignupsSeen, readSignupsSeenAt } from '@/lib/adminSignupsSeen';
import { formatPhoneDisplay } from '@/lib/formatPhone';
import { ActivityFeed, useUserActivity } from './UserActivityDialog';

type Account = { id: string; full_name: string | null; email: string | null; phone: string | null; created_at: string; avatar_url?: string | null; last_sign_in_at?: string | null; city?: string | null };
type LastActivity = { user_id: string; last_at: string; last_kind: string; activity_count: number; last_sign_in_at?: string | null };

const when = (iso: string) => new Date(iso).toLocaleString('he-IL', { day: '2-digit', month: '2-digit', year: '2-digit', hour: '2-digit', minute: '2-digit' });
const KIND_LABEL: Record<string, string> = { rita: 'כתב לריטה', listing: 'הוסיף נכס', lead: 'הוסיף לקוח', campaign: 'יצא לקמפיין', credit: 'פעולה בארנק', whatsapp: 'כתב לריטה בוואטסאפ', login: 'נכנס למערכת' };

/** Where a new user stands: not logged in yet, logged in without activity, or the latest thing they did. */
function stageOf(account: Account, last?: LastActivity): { text: string; tone: string } {
  if (last && last.last_kind !== 'login') return { text: `${KIND_LABEL[last.last_kind] ?? 'פעיל'} · ${when(last.last_at)}`, tone: 'text-success' };
  const signedIn = last?.last_sign_in_at ?? account.last_sign_in_at;
  // Signing up is itself a login, so a user with no action yet is "registered", never "not logged in".
  if (signedIn) return { text: `נכנס, עוד לא ביצע פעולה · ${when(signedIn)}`, tone: 'text-warning' };
  return { text: 'נרשם, עוד לא ביצע פעולה', tone: 'text-warning' };
}

/** Above the users table: every signup, newest first, in a scrolling list; a tap opens the full card below it. */
export function RecentSignupsSummary({ accounts, roleLabel, officeOf, countsOf, onOpenCrm }: {
  accounts: Account[];
  roleLabel: (id: string) => string;
  officeOf: (id: string) => string | null;
  countsOf: (id: string) => { listings_count: number; buyers_count: number } | undefined;
  onOpenCrm: (account: Account) => void;
}) {
  const { user } = useAuth();
  // The comparison point is frozen on entry; the visit itself becomes the next comparison point.
  const since = useRef(readSignupsSeenAt(user?.id));
  useEffect(() => { if (user?.id) markSignupsSeen(user.id); }, [user?.id]);
  const [openId, setOpenId] = useState<string | null>(null);
  const lastActivity = useQuery({ queryKey: ['super-admin-users-last-activity'], staleTime: 60000, queryFn: async () => {
    const { data, error } = await (supabase.rpc as any)('super_admin_users_last_activity');
    if (error) throw error;
    return Object.fromEntries(((data ?? []) as LastActivity[]).map(r => [r.user_id, r]));
  } });
  const ritaChats = useQuery({ queryKey: ['super-admin-rita-chat-counts', accounts.length], staleTime: 60000, queryFn: async () => {
    const counts: Record<string, number> = {};
    const { data, error } = await supabase.from('rita_live_sessions').select('user_id').in('user_id', accounts.map(a => a.id).slice(0, 300));
    if (error) throw error;
    for (const r of (data ?? []) as { user_id: string | null }[]) if (r.user_id) counts[r.user_id] = (counts[r.user_id] ?? 0) + 1;
    return counts;
  } });
  const sorted = [...accounts].sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at));
  const fresh = sorted.filter(a => Date.parse(a.created_at) > since.current).length;
  if (!sorted.length) return null;
  return <section aria-label="נרשמים אחרונים" dir="rtl" className="space-y-2">
    <h2 className="text-sm font-bold">{fresh ? `${fresh} נרשמים חדשים מאז הביקור האחרון` : 'נרשמים אחרונים'}</h2>
    <ul className="relative max-h-[26rem] space-y-1.5 overflow-y-auto overscroll-contain pe-1">
      {sorted.map(a => {
        const isNew = Date.parse(a.created_at) > since.current;
        const open = openId === a.id;
        const stage = stageOf(a, lastActivity.data?.[a.id]);
        const name = a.full_name?.trim() || 'ללא שם';
        return <li key={a.id} className={`rounded-xl border bg-card ${isNew ? 'border-primary/40' : 'border-border/60'}`}>
          <button type="button" aria-expanded={open} className={`flex w-full items-center gap-2 px-2 py-2 text-right ${open ? 'sticky top-0 z-10 rounded-t-xl border-b border-border/50 bg-card shadow-sm' : ''}`} onClick={event => { const li = event.currentTarget.parentElement; setOpenId(open ? null : a.id); if (!open && li) requestAnimationFrame(() => { const list = li.parentElement; if (list) list.scrollTo({ top: li.offsetTop, behavior: 'smooth' }); }); }}>
            <Face account={a} />
            <span className="min-w-0 flex-1">
              <span className="flex items-center gap-1.5 text-sm font-semibold">{isNew && <span className="h-2 w-2 shrink-0 rounded-full bg-primary" aria-label="חדש" />}<span className="truncate">{name}</span><span className="shrink-0 text-xs font-normal text-muted-foreground">{roleLabel(a.id)}</span><span className="ms-auto flex shrink-0 items-center gap-2 text-xs font-normal tabular-nums text-muted-foreground"><span className="flex items-center gap-0.5" aria-label={`${countsOf(a.id)?.listings_count ?? 0} נכסים`} title="נכסים"><Home className="h-3.5 w-3.5" aria-hidden />{countsOf(a.id)?.listings_count ?? 0}</span><span className="flex items-center gap-0.5" aria-label={`${ritaChats.data?.[a.id] ?? 0} צ׳אטים עם ריטה`} title="צ׳אטים עם ריטה"><MessageCircle className="h-3.5 w-3.5" aria-hidden />{ritaChats.data?.[a.id] ?? 0}</span></span></span>
              <span className={`block truncate text-xs ${stage.tone}`}>{stage.text}</span>
            </span>
            <span className="shrink-0 text-[11px] text-muted-foreground" dir="ltr">{when(a.created_at)}</span>
            <ChevronDown className={`h-4 w-4 shrink-0 text-muted-foreground transition-transform ${open ? 'rotate-180' : ''}`} aria-hidden />
          </button>
          {open && <SignupDetails account={{ ...a, last_sign_in_at: lastActivity.data?.[a.id]?.last_sign_in_at ?? a.last_sign_in_at }} name={name} office={officeOf(a.id)} role={roleLabel(a.id)} counts={countsOf(a.id)} onOpenCrm={() => onOpenCrm(a)} />}
        </li>;
      })}
    </ul>
  </section>;
}

function Face({ account, size = 'h-9 w-9' }: { account: Account; size?: string }) {
  return account.avatar_url
    ? <img src={account.avatar_url} alt="" loading="lazy" className={`${size} shrink-0 rounded-full object-cover`} />
    : <span aria-hidden className={`${size} flex shrink-0 items-center justify-center rounded-full bg-muted text-xs font-bold text-muted-foreground`}>{(account.full_name || '?').trim().charAt(0)}</span>;
}

function SignupDetails({ account, name, office, role, counts, onOpenCrm }: { account: Account; name: string; office: string | null; role: string; counts?: { listings_count: number; buyers_count: number }; onOpenCrm: () => void }) {
  const feed = useUserActivity(account.id);
  const facts: [string, string][] = [
    ['טלפון', account.phone ? formatPhoneDisplay(account.phone) : 'אין'],
    ['אימייל', account.email || 'אין'],
    ['סוג משתמש', role || 'לא הוגדר'],
    ['משרד', office || 'אין'],
    ['עיר', account.city || 'אין'],
    ['נכסים / קונים', counts ? `${counts.listings_count} / ${counts.buyers_count}` : 'אין'],
    ['נרשם', when(account.created_at)],
    ['כניסה אחרונה', account.last_sign_in_at ? when(account.last_sign_in_at) : 'בהרשמה'],
  ];
  return <div className="space-y-3 border-t border-border/60 px-3 pb-3 pt-2">
    <button type="button" onClick={onOpenCrm} className="flex items-center gap-2 text-right text-base font-bold text-primary hover:underline"><Face account={account} size="h-10 w-10" />{name}</button>
    <dl className="grid grid-cols-2 gap-x-3 gap-y-1 text-xs">
      {facts.map(([label, value]) => <div key={label} className="min-w-0"><dt className="text-muted-foreground">{label}</dt><dd className="break-words font-medium" dir={label === 'טלפון' || label === 'אימייל' ? 'ltr' : undefined} style={{ textAlign: 'right' }}>{value}</dd></div>)}
    </dl>
    <ActivityFeed rows={feed.data} loading={feed.isLoading} failed={feed.isError} userName={name} userAvatar={account.avatar_url} className="max-h-96" />
  </div>;
}
