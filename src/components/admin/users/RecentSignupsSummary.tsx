import { CreditCoins } from '@/components/icons/CreditCoins';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ChevronDown, Home, LogIn, MessageCircle, Wallet } from 'lucide-react';
import { toast } from 'sonner';
import { useHealedAvatar } from '@/hooks/useHealedAvatar';
import { useWorkspace } from '@/hooks/useWorkspace';
import { useNavigate } from '@/lib/router-compat';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/hooks/useAuth';
import { markSignupsSeen, readSignupsSeenAt } from '@/lib/adminSignupsSeen';
import { formatPhoneDisplay } from '@/lib/formatPhone';
import { ActivityFeed, useUserActivity } from './UserActivityDialog';
import { RitaReplayButton } from './RitaReplayDialog';

type Account = { id: string; full_name: string | null; email: string | null; phone: string | null; created_at: string; avatar_url?: string | null; last_sign_in_at?: string | null; city?: string | null; gender?: string | null };
type LastActivity = { user_id: string; last_at: string; last_kind: string; activity_count: number; last_sign_in_at?: string | null };

const when = (iso: string) => new Date(iso).toLocaleString('he-IL', { day: '2-digit', month: '2-digit', year: '2-digit', hour: '2-digit', minute: '2-digit' });
const KIND_LABEL: Record<string, string> = { rita: 'כתב לריטה', listing: 'הוסיף נכס', lead: 'הוסיף לקוח', campaign: 'יצא לקמפיין', credit: 'פעולה בארנק', whatsapp: 'כתב לריטה בוואטסאפ', login: 'נכנס למערכת' };

/** Where a new user stands: not logged in yet, logged in without activity, or the latest thing they did. */
function stageOf(account: Account, last?: LastActivity, acted = false): { text: string; tone: string } {
  if (last && last.last_kind !== 'login') return { text: `${KIND_LABEL[last.last_kind] ?? 'פעיל'} · ${when(last.last_at)}`, tone: 'text-success' };
  // Properties or messages prove activity even when the activity feed has nothing yet.
  if (acted) return { text: 'פעיל במערכת', tone: 'text-success' };
  const signedIn = last?.last_sign_in_at ?? account.last_sign_in_at;
  // Signing up is itself a login, so a user with no action yet is "registered", never "not logged in".
  if (signedIn) return { text: `נכנס, עוד לא ביצע פעולה · ${when(signedIn)}`, tone: 'text-warning' };
  return { text: 'נרשם, עוד לא ביצע פעולה', tone: 'text-warning' };
}

/** Above the users table: every signup, newest first, in a scrolling list; a tap opens the full card below it. */
export function RecentSignupsSummary({ accounts, roleLabel, officeOf, countsOf, balanceOf, onOpenCrm }: {
  /** Current wallet balance in credits. */
  balanceOf?: (id: string) => number | undefined;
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
  const { setActiveWorkspace } = useWorkspace();
  const navigate = useNavigate();
  // Quick entry: the Super Admin switches into this account's workspace in one tap.
  const enter = async (id: string) => { try { await setActiveWorkspace(id); navigate('/clients/all?view=properties'); } catch { toast.error('לא ניתן לפתוח את מרחב העבודה. נסו שוב.'); } };
  const lastActivity = useQuery({ queryKey: ['super-admin-users-last-activity'], staleTime: 60000, queryFn: async () => {
    const { data, error } = await (supabase.rpc as any)('super_admin_users_last_activity');
    if (error) throw error;
    return Object.fromEntries(((data ?? []) as LastActivity[]).map(r => [r.user_id, r]));
  } });
  // Live counts read straight from the tables, so the cards stay right even before the summary functions update.
  const live = useQuery({ queryKey: ['super-admin-signup-live-counts', accounts.length], staleTime: 60000, queryFn: async () => {
    const ids = accounts.map(a => a.id).slice(0, 300);
    const messages: Record<string, number> = {};
    const listings: Record<string, number> = {};
    const add = (map: Record<string, number>, id: string | null | undefined, n = 1) => { if (id) map[id] = (map[id] ?? 0) + n; };
    const { data: sessions } = await supabase.from('rita_live_sessions').select('id,user_id').in('user_id', ids);
    const owner = new Map(((sessions ?? []) as { id: string; user_id: string | null }[]).map(r => [r.id, r.user_id]));
    if (owner.size) {
      const { data: rows } = await supabase.from('rita_live_messages').select('session_id').in('session_id', [...owner.keys()]).limit(20000);
      for (const r of (rows ?? []) as { session_id: string }[]) add(messages, owner.get(r.session_id));
    }
    const { data: drawer } = await supabase.from('ai_drawer_history').select('user_id').in('user_id', ids).limit(20000);
    for (const r of (drawer ?? []) as { user_id: string }[]) add(messages, r.user_id);
    const { data: own } = await supabase.from('listings').select('workspace_owner_id,user_id').or(`workspace_owner_id.in.(${ids.join(',')}),user_id.in.(${ids.join(',')})`).limit(20000);
    for (const r of (own ?? []) as { workspace_owner_id: string | null; user_id: string | null }[]) add(listings, r.workspace_owner_id ?? r.user_id);
    return { messages, listings };
  } });
  const listingsOf = (id: string) => Math.max(countsOf(id)?.listings_count ?? 0, live.data?.listings[id] ?? 0);
  const messagesOf = (id: string) => live.data?.messages[id] ?? 0;
  const sorted = [...accounts].sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at));
  const fresh = sorted.filter(a => Date.parse(a.created_at) > since.current).length;
  if (!sorted.length) return null;
  return <section aria-label="נרשמים אחרונים" dir="rtl" className="space-y-2">
    <h2 className="text-sm font-bold">{fresh ? `${fresh} נרשמים חדשים מאז הביקור האחרון` : 'נרשמים אחרונים'}</h2>
    <ul className="relative max-h-[26rem] space-y-1.5 overflow-y-auto overscroll-contain pe-1">
      {sorted.map(a => {
        const isNew = Date.parse(a.created_at) > since.current;
        const open = openId === a.id;
        const stage = stageOf(a, lastActivity.data?.[a.id], listingsOf(a.id) + messagesOf(a.id) > 0);
        const name = a.full_name?.trim() || 'ללא שם';
        return <li key={a.id} className={`rounded-xl border bg-card ${isNew ? 'border-primary/40' : 'border-border/60'}`}>
          <button type="button" aria-expanded={open} className={`flex w-full items-center gap-2 px-2 py-2 text-right ${open ? 'sticky top-0 z-10 rounded-t-xl border-b border-border/50 bg-card shadow-sm' : ''}`} onClick={event => { const li = event.currentTarget.parentElement; setOpenId(open ? null : a.id); if (!open && li) requestAnimationFrame(() => { const list = li.parentElement; if (list) list.scrollTo({ top: li.offsetTop, behavior: 'smooth' }); }); }}>
            <Face account={a} />
            <span className="min-w-0 flex-1">
              <span className="flex items-center gap-1.5 text-sm font-semibold">{isNew && <span className="h-2 w-2 shrink-0 rounded-full bg-primary" aria-label="חדש" />}<span className="truncate">{name}</span><span className="shrink-0 text-xs font-normal text-muted-foreground">{roleLabel(a.id)}</span>
                {/* Counters: the number on the right, its small icon on the left. */}
                <span className="ms-auto flex shrink-0 items-center gap-2.5 text-xs font-normal tabular-nums text-muted-foreground">
                  {balanceOf && <span className="flex items-center gap-0.5" aria-label={`${Math.round(balanceOf(a.id) ?? 0)} קרדיטים בארנק`} title="קרדיטים בארנק">{Math.round(balanceOf(a.id) ?? 0)}<CreditCoins className="h-3 w-3" aria-hidden /></span>}
                  <span className="flex items-center gap-0.5" aria-label={`${listingsOf(a.id)} נכסים`} title="נכסים">{listingsOf(a.id)}<Home className="h-3 w-3" aria-hidden /></span>
                  <span className="flex items-center gap-0.5" aria-label={`${messagesOf(a.id)} הודעות עם ריטה`} title="הודעות עם ריטה">{messagesOf(a.id)}<MessageCircle className="h-3 w-3" aria-hidden /></span>
                </span>
                {open && <span role="button" tabIndex={0} aria-label={`כניסה למרחב העבודה של ${name}`} title="כניסה למרחב העבודה" className="-my-1 flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-primary hover:bg-primary/10" onClick={event => { event.stopPropagation(); void enter(a.id); }} onKeyDown={event => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); event.stopPropagation(); void enter(a.id); } }}><LogIn className="h-4 w-4" aria-hidden /></span>}
              </span>
              <span className="mt-0.5 flex items-center gap-2"><span className={`min-w-0 flex-1 truncate text-xs ${stage.tone}`}>{stage.text}</span><span className="shrink-0 text-[11px] text-muted-foreground" dir="ltr">{when(a.created_at)}</span><ChevronDown className={`h-4 w-4 shrink-0 text-muted-foreground transition-transform ${open ? 'rotate-180' : ''}`} aria-hidden /></span>
            </span>
          </button>
          {open && <SignupDetails account={{ ...a, last_sign_in_at: lastActivity.data?.[a.id]?.last_sign_in_at ?? a.last_sign_in_at }} name={name} office={officeOf(a.id)} role={roleLabel(a.id)} counts={{ listings_count: listingsOf(a.id), buyers_count: countsOf(a.id)?.buyers_count ?? 0 }} onOpenCrm={() => onOpenCrm(a)} />}
        </li>;
      })}
    </ul>
  </section>;
}

export function Face({ account, size = 'h-9 w-9' }: { account: Account; size?: string }) {
  // A photo that fails to load shows the letter and asks the server to find it again (sign in provider, then WhatsApp).
  const photo = useHealedAvatar(account.id, account.avatar_url);
  return photo.src
    ? <img src={photo.src} onError={photo.onError} alt="" loading="lazy" className={`${size} shrink-0 rounded-full object-cover`} />
    : <span aria-hidden className={`${size} flex shrink-0 items-center justify-center rounded-full bg-muted text-xs font-bold text-muted-foreground`}>{(account.full_name || '?').trim().charAt(0)}</span>;
}

export function SignupDetails({ account, name, office, role, counts, onOpenCrm, timeline }: { account: Account; name: string; office: string | null; role: string; counts?: { listings_count: number; buyers_count: number; imported_count?: number }; onOpenCrm: () => void; /** One unified history in place of the activity feed. */ timeline?: ReactNode }) {
  const feed = useUserActivity(timeline ? null : account.id);
  const facts: [string, string][] = [
    ['טלפון', account.phone ? formatPhoneDisplay(account.phone) : 'אין'],
    ['אימייל', account.email || 'אין'],
    ['סוג משתמש', role || 'לא הוגדר'],
    ['מגדר', account.gender === 'female' ? 'אישה' : account.gender === 'male' ? 'גבר' : 'לא הוגדר (פנייה בלשון זכר)'],
    ['משרד', office || 'אין'],
    ['עיר', account.city || 'אין'],
    ['נכסים / קונים', counts ? `${counts.listings_count} / ${counts.buyers_count}` : 'אין'],
    ...(counts?.imported_count ? [['נכסים שייבאנו מראש', `${counts.imported_count} מייבוא המתווכים`] as [string, string]] : []),
    [account.gender === 'female' ? 'נרשמה' : 'נרשם', when(account.created_at)],
    ['כניסה אחרונה', account.last_sign_in_at ? when(account.last_sign_in_at) : 'בהרשמה'],
  ];
  return <div className="space-y-3 border-t border-border/60 px-3 pb-3 pt-2">
    <button type="button" onClick={onOpenCrm} className="flex items-center gap-2 text-right text-base font-bold text-primary hover:underline"><Face account={account} size="h-10 w-10" />{name}</button>
    <dl className="grid grid-cols-2 gap-x-3 gap-y-1 text-xs">
      {facts.map(([label, value]) => <div key={label} className="min-w-0"><dt className="text-muted-foreground">{label}</dt><dd className="break-words font-medium" dir={label === 'טלפון' || label === 'אימייל' ? 'ltr' : undefined} style={{ textAlign: 'right' }}>{value}</dd></div>)}
    </dl>
    <RitaReplayButton id={account.id} name={name} />
    {timeline ?? <ActivityFeed rows={feed.data} loading={feed.isLoading} failed={feed.isError} userName={name} userAvatar={account.avatar_url} userGender={account.gender} className="max-h-96" chainScroll />}
  </div>;
}
