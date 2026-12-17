import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Activity, Ban, ChevronDown, Compass, PackageOpen, CircleCheck, Home, IdCard, Lightbulb, LogIn, MessageCircle, MoreVertical, Pencil, Phone, StickyNote, Trash2, Wallet } from 'lucide-react';
import { toast } from 'sonner';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/hooks/useAuth';
import { useWorkspace } from '@/hooks/useWorkspace';
import { useNavigate } from '@/lib/router-compat';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { SelectBox } from '@/components/ui/multi-select-controls';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { WhatsAppIcon } from '@/components/properties/WhatsAppIcon';
import { markSignupsSeen, readSignupsSeenAt } from '@/lib/adminSignupsSeen';
import { Face, SignupDetails } from './RecentSignupsSummary';
import { ACTION_LABEL, useUsersPulse, type LastAction } from './useUsersPulse';

export type CommandAccount = { id: string; full_name: string | null; email: string | null; phone: string | null; created_at: string; avatar_url?: string | null; last_sign_in_at?: string | null; city?: string | null; gender?: string | null; is_suspended?: boolean | null };
type StatusKey = 'new' | 'active' | 'dormant' | 'stuck';
type TabKey = 'recent' | StatusKey | 'all';

const DAY = 86400000;
const STATUS: Record<StatusKey, { label: string; chip: string; ring: string; edge: string }> = {
  new: { label: 'חדש', chip: 'bg-primary/10 text-primary', ring: 'ring-primary', edge: 'border-s-primary' },
  active: { label: 'פעיל', chip: 'bg-success/15 text-success', ring: 'ring-success', edge: 'border-s-success' },
  dormant: { label: 'רדום', chip: 'bg-warning/15 text-warning', ring: 'ring-warning', edge: 'border-s-warning' },
  stuck: { label: 'תקוע', chip: 'bg-destructive/10 text-destructive', ring: 'ring-destructive', edge: 'border-s-destructive' },
};
const TABS: { key: TabKey; label: string; tile: string }[] = [
  { key: 'recent', label: 'אחרונים', tile: 'text-primary bg-primary/10 border-primary/30' },
  { key: 'active', label: 'פעילים', tile: 'text-success bg-success/10 border-success/30' },
  { key: 'dormant', label: 'רדומים', tile: 'text-warning bg-warning/10 border-warning/30' },
  { key: 'stuck', label: 'תקועים', tile: 'text-destructive bg-destructive/10 border-destructive/30' },
  { key: 'all', label: 'כולם', tile: 'text-foreground bg-muted/60 border-border' },
];
const FEMALE_ACTION: Record<string, string> = { rita: 'כתבה לריטה', listing: 'הוסיפה נכס', lead: 'הוסיפה לקוח', campaign: 'יצאה לקמפיין', credit: 'פעולה בארנק', whatsapp: 'כתבה לריטה בוואטסאפ', login: 'נכנסה למערכת' };

const firstName = (name: string | null | undefined) => (name ?? '').trim().split(/\s+/)[0] ?? '';
const intlPhone = (raw: string | null | undefined) => {
  const d = (raw ?? '').replace(/\D/g, '');
  if (!d) return '';
  return d.startsWith('972') ? d : d.startsWith('0') ? `972${d.slice(1)}` : d;
};
/** "לפני 5 דקות", "לפני 3 שעות", "לפני יומיים" */
export function ago(iso: string) {
  const ms = Date.now() - Date.parse(iso);
  const min = Math.max(1, Math.round(ms / 60000));
  if (min < 60) return min === 1 ? 'לפני דקה' : `לפני ${min} דקות`;
  const h = Math.round(min / 60);
  if (h < 24) return h === 1 ? 'לפני שעה' : h === 2 ? 'לפני שעתיים' : `לפני ${h} שעות`;
  const days = Math.round(h / 24);
  if (days < 30) return days === 1 ? 'אתמול' : days === 2 ? 'לפני יומיים' : `לפני ${days} ימים`;
  const months = Math.round(days / 30);
  return months === 1 ? 'לפני חודש' : months === 2 ? 'לפני חודשיים' : `לפני ${months} חודשים`;
}
const actionText = (last: LastAction, female: boolean) => `${(female ? FEMALE_ACTION : ACTION_LABEL)[last.kind] ?? (female ? 'פעילה' : 'פעיל')} · ${ago(last.at)}`;

/** A ready WhatsApp message per stage, by the user's gender, first name only. */
function nudgeText(status: StatusKey, account: CommandAccount, from: string, credits: number) {
  const f = account.gender === 'female';
  const g = (m: string, w: string) => (f ? w : m);
  const hi = `היי ${firstName(account.full_name) || ''}`.trim();
  const me = from ? `כאן ${from} מצוות TORAFF` : 'כאן צוות TORAFF';
  if (status === 'stuck') return `${hi}, ${me} 👋\nראיתי שנרשמת ועוד לא התחלת. רוצה שריטה תעלה בשבילך את הנכסים הראשונים? זה לוקח דקה, רק לכתוב לה "תעלי את הנכסים שלי".`;
  if (status === 'dormant') return `${hi}, ${me} 👋\nמזמן לא ראינו אותך במערכת.${credits > 0 ? ` יש לך ${Math.round(credits)} קרדיטים בארנק שמחכים לך.` : ''} ריטה מוכנה להמשיך מאיפה שעצרת, רק לכתוב לה.`;
  if (status === 'new') return `${hi}, ${g('ברוך הבא', 'ברוכה הבאה')} ל TORAFF! ${me}, ואני כאן לכל שאלה.\nהכי מהיר להתחיל: לכתוב לריטה "תעלי את הנכסים שלי".`;
  return `${hi}, ${me} 💪\nרואים ש${g('אתה עובד', 'את עובדת')} יפה במערכת. יש משהו שנוכל לשפר בשבילך?`;
}
const suggestion = (s: StatusKey, f: boolean) => ({
  stuck: `${f ? 'נרשמה ולא התחילה' : 'נרשם ולא התחיל'}. כדאי לשלוח הודעה קצרה עם צעד ראשון.`,
  dormant: `${f ? 'לא פעילה' : 'לא פעיל'} כבר זמן מה. כדאי להזכיר ולהחזיר לפעילות.`,
  new: `${f ? 'נרשמה' : 'נרשם'} עכשיו. הודעת ברוכים הבאים אישית מגדילה את הסיכוי ${f ? 'שתתחיל' : 'שיתחיל'}.`,
  active: '',
})[s];

export function UsersCommandCenter({ accounts: allAccounts, isImported, sourceOf, onOpenImports, roleLabel, officeOf, listingsOf, buyersOf, balanceOf, onOpenCrm, onActivity, onEdit, onDelete, canDelete, onToggleSuspend, renderControls, selecting, selected, onToggleSelect }: {
  accounts: CommandAccount[];
  /** Accounts created by the broker/developer import; until they sign in they are managed only in the import area. */
  isImported: (id: string) => boolean;
  /** Where the account came from, as far as we know. */
  sourceOf: (id: string) => string;
  onOpenImports: () => void;
  roleLabel: (id: string) => string;
  officeOf: (id: string) => string | null;
  listingsOf: (id: string) => number;
  buyersOf: (id: string) => number;
  balanceOf: (id: string) => number | undefined;
  onOpenCrm: (a: CommandAccount) => void;
  onActivity: (a: CommandAccount) => void;
  onEdit: (a: CommandAccount) => void;
  onDelete: (a: CommandAccount) => void;
  canDelete: (id: string) => boolean;
  onToggleSuspend: (a: CommandAccount) => void;
  /** Quick inline editors for an open card: user type, wallet credits, invitations. */
  renderControls: (a: CommandAccount) => ReactNode;
  selecting: boolean;
  selected: string[];
  onToggleSelect: (id: string) => void;
}) {
  const { user } = useAuth();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const { setActiveWorkspace } = useWorkspace();
  const since = useRef(readSignupsSeenAt(user?.id));
  useEffect(() => { if (user?.id) markSignupsSeen(user.id); }, [user?.id]);
  const allIds = useMemo(() => allAccounts.map(a => a.id), [allAccounts]);
  const pulse = useUsersPulse(allIds);
  const signedInOf = (a: CommandAccount) => pulse.signedInOf(a.id) ?? a.last_sign_in_at ?? null;
  // Imported accounts that never signed in are not our users yet: they stay in the import area.
  const waiting = allAccounts.filter(a => isImported(a.id) && !signedInOf(a));
  const accounts = useMemo(() => allAccounts.filter(a => !(isImported(a.id) && !(pulse.signedInOf(a.id) ?? a.last_sign_in_at))), [allAccounts, isImported, pulse]);
  const originOf = (a: CommandAccount) => {
    const base = sourceOf(a.id);
    const first = pulse.firstRitaChannelOf(a.id);
    if ((base === 'הרשמה עצמית' || base.startsWith('כניסה ישירה')) && first?.channel === 'whatsapp' && Date.parse(first.at) <= Date.parse(a.created_at) + 600000) return 'הגיע דרך ריטה בוואטסאפ';
    return base;
  };
  const [tab, setTab] = useState<TabKey>('recent');
  const [openId, setOpenId] = useState<string | null>(null);
  const [limit, setLimit] = useState(30);
  const [note, setNote] = useState<{ account: CommandAccount; text: string } | null>(null);
  const [nudge, setNudge] = useState<{ account: CommandAccount; text: string } | null>(null);
  const adminFirst = firstName(accounts.find(a => a.id === user?.id)?.full_name);

  // The Super Admin's own notes and reminders about each account, newest first.
  const notes = useQuery({ queryKey: ['super-admin-user-notes', user?.id], enabled: !!user?.id, staleTime: 30000, queryFn: async () => {
    const { data, error } = await (supabase as any).from('interaction_activity_log').select('content,created_at,metadata').eq('user_id', user!.id).eq('metadata->>source', 'super_admin_user_note').order('created_at', { ascending: false }).limit(1000);
    if (error) throw error;
    const map: Record<string, { content: string; created_at: string; kind: string }[]> = {};
    for (const r of (data ?? []) as { content: string; created_at: string; metadata: { target_user_id?: string; kind?: string } }[]) {
      const id = r.metadata?.target_user_id; if (!id) continue;
      (map[id] ??= []).push({ content: r.content, created_at: r.created_at, kind: r.metadata?.kind ?? 'note' });
    }
    return map;
  } });
  const saveNote = useMutation({ mutationFn: async ({ account, text, kind }: { account: CommandAccount; text: string; kind: 'note' | 'nudge' }) => {
    const local = intlPhone(account.phone);
    let leadId: string | null = null;
    if (local) {
      const zero = `0${local.slice(3)}`;
      const { data } = await supabase.from('leads').select('id').in('phone_number', [zero, local, `+${local}`]).limit(1).maybeSingle();
      leadId = data?.id ?? null;
    }
    const { error } = await (supabase as any).from('interaction_activity_log').insert({
      user_id: user!.id, thread_key: leadId ? `lead:${leadId}` : `admin-user:${account.id}`, platform: kind === 'nudge' ? 'whatsapp' : 'internal', action_type: 'note',
      actor_type: 'human', actor_id: user!.id, actor_label: 'סופר אדמין', content: text,
      metadata: { source: 'super_admin_user_note', kind, target_user_id: account.id, lead_id: leadId },
    });
    if (error) throw error;
  }, onSuccess: (_d, v) => { void qc.invalidateQueries({ queryKey: ['super-admin-user-notes'] }); if (v.kind === 'note') { setNote(null); toast.success('ההערה נשמרה'); } }, onError: () => toast.error('השמירה נכשלה. נסו שוב.') });

  const enter = async (id: string) => { try { await setActiveWorkspace(id); navigate('/properties'); } catch { toast.error('לא ניתן לפתוח את מרחב העבודה. נסו שוב.'); } };

  const listings = (id: string) => Math.max(listingsOf(id), pulse.liveListingsOf(id));
  const statusOf = (a: CommandAccount): StatusKey => {
    const last = pulse.lastActionOf(a.id);
    const acted = !!last || listings(a.id) > 0 || pulse.messagesOf(a.id) > 0;
    const now = Date.now();
    if (!acted) return now - Date.parse(a.created_at) < 2 * DAY ? 'new' : 'stuck';
    const ref = last?.at ?? pulse.signedInOf(a.id) ?? a.last_sign_in_at ?? a.created_at;
    return now - Date.parse(ref) < 7 * DAY ? 'active' : 'dormant';
  };
  const sorted = useMemo(() => [...accounts].sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at)), [accounts]);
  const withStatus = sorted.map(a => ({ a, s: statusOf(a) }));
  const inTab = (key: TabKey, row: { a: CommandAccount; s: StatusKey }) => key === 'all' ? true : key === 'recent' ? Date.now() - Date.parse(row.a.created_at) < 14 * DAY : key === 'new' ? row.s === 'new' : row.s === key;
  const count = (key: TabKey) => withStatus.filter(r => inTab(key, r)).length;
  const visible = withStatus.filter(r => inTab(tab, r));
  // Active users sort by their latest action; the rest keep the newest signup first.
  if (tab === 'active' || tab === 'dormant') visible.sort((x, y) => (pulse.lastActionOf(y.a.id)?.at ?? '').localeCompare(pulse.lastActionOf(x.a.id)?.at ?? ''));
  useEffect(() => setLimit(30), [tab, accounts.length]);
  const fresh = sorted.filter(a => Date.parse(a.created_at) > since.current).length;

  return <section aria-label="מרכז שליטה במשתמשים" dir="rtl" className="space-y-3">
    {fresh > 0 && <p className="text-sm font-bold text-primary">{fresh} נרשמים חדשים מאז הביקור האחרון</p>}
    <div role="tablist" aria-label="סינון משתמשים לפי מצב" className="grid grid-cols-5 gap-1.5">
      {TABS.map(t => <button key={t.key} type="button" role="tab" aria-selected={tab === t.key} onClick={() => { setTab(t.key); setOpenId(null); }}
        className={`flex flex-col items-center rounded-xl border px-1 py-2 transition ${t.tile} ${tab === t.key ? 'ring-2 ring-current ring-offset-1 ring-offset-background' : 'opacity-80 hover:opacity-100'}`}>
        <span className="text-lg font-extrabold leading-none tabular-nums">{count(t.key)}</span>
        <span className="mt-1 text-[11px] font-semibold">{t.label}</span>
      </button>)}
    </div>
    {waiting.length > 0 && <button type="button" onClick={onOpenImports} className="flex w-full items-center gap-2 rounded-xl border border-dashed px-3 py-2 text-right text-xs text-muted-foreground hover:bg-muted/50">
      <PackageOpen className="h-4 w-4 shrink-0" aria-hidden />
      <span className="flex-1">{waiting.length} חשבונות מיובאים שעוד לא נכנסו לא נספרים כאן. הם מנוהלים בייבוא מתווכים ויזמים.</span>
      <span className="shrink-0 font-semibold text-primary">מעבר</span>
    </button>}
    {!visible.length && <p className="py-6 text-center text-sm text-muted-foreground">אין משתמשים בקבוצה הזו</p>}
    <ul className="space-y-2">
      {visible.slice(0, limit).map(({ a, s }) => {
        const st = STATUS[s];
        const open = openId === a.id;
        const female = a.gender === 'female';
        const name = a.full_name?.trim() || 'ללא שם';
        const last = pulse.lastActionOf(a.id);
        const signedIn = signedInOf(a);
        const stage = last ? actionText(last, female) : signedIn ? `${female ? 'נכנסה' : 'נכנס'} ${ago(signedIn)}, עוד לא ${female ? 'ביצעה' : 'ביצע'} פעולה` : `${female ? 'נרשמה' : 'נרשם'}, עוד לא ${female ? 'ביצעה' : 'ביצע'} פעולה`;
        const credits = balanceOf(a.id) ?? 0;
        const phone = intlPhone(a.phone);
        const myNotes = notes.data?.[a.id] ?? [];
        const lastNudge = myNotes.find(n => n.kind === 'nudge');
        const isNew = Date.parse(a.created_at) > since.current;
        const iconBtn = 'flex h-9 w-9 shrink-0 items-center justify-center rounded-full transition hover:scale-105 disabled:opacity-40';
        return <li key={a.id} className={`overflow-hidden rounded-2xl border border-s-4 bg-card shadow-sm ${st.edge} ${a.is_suspended ? 'opacity-60' : ''}`}>
          <div className="flex items-start gap-2 px-2.5 pt-2.5">
            {selecting && canDelete(a.id) && <SelectBox label={`בחירת ${name}`} checked={selected.includes(a.id)} onChange={() => onToggleSelect(a.id)} />}
            <button type="button" aria-expanded={open} aria-label={`${open ? 'סגירת' : 'פתיחת'} הכרטיס של ${name}`} className="flex min-w-0 flex-1 items-start gap-2 text-right" onClick={() => setOpenId(open ? null : a.id)}>
              <span className={`shrink-0 rounded-full ring-2 ring-offset-2 ring-offset-card ${st.ring}`}><Face account={a} /></span>
              <span className="min-w-0 flex-1">
                <span className="flex items-center gap-1.5">
                  {isNew && <span className="h-2 w-2 shrink-0 rounded-full bg-primary" aria-label="חדש" />}
                  <span className="truncate text-sm font-bold">{name}</span>
                  <span className="shrink-0 text-xs text-muted-foreground">{roleLabel(a.id)}</span>
                  <span className="ms-auto flex shrink-0 items-center gap-2.5 text-xs tabular-nums text-muted-foreground">
                    <span className="flex items-center gap-0.5" title="קרדיטים בארנק" aria-label={`${Math.round(credits)} קרדיטים בארנק`}>{Math.round(credits)}<Wallet className="h-3 w-3" aria-hidden /></span>
                    <span className="flex items-center gap-0.5" title="נכסים" aria-label={`${listings(a.id)} נכסים`}>{listings(a.id)}<Home className="h-3 w-3" aria-hidden /></span>
                    <span className="flex items-center gap-0.5" title="הודעות עם ריטה" aria-label={`${pulse.messagesOf(a.id)} הודעות עם ריטה`}>{pulse.messagesOf(a.id)}<MessageCircle className="h-3 w-3" aria-hidden /></span>
                  </span>
                </span>
                <span className="mt-1 flex items-center gap-1.5">
                  <span className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-bold ${st.chip}`}>{a.is_suspended ? 'מושהה' : st.label}</span>
                  <span className="min-w-0 flex-1 truncate text-xs text-foreground/80">{stage}</span>
                  <ChevronDown className={`h-4 w-4 shrink-0 text-muted-foreground transition-transform ${open ? 'rotate-180' : ''}`} aria-hidden />
                </span>
                <span className="mt-0.5 flex items-center gap-1.5 text-[11px] text-muted-foreground">
                  <span className="flex shrink-0 items-center gap-0.5 rounded-full bg-sky-500/10 px-1.5 py-0.5 font-medium text-sky-700" title="מאיפה הגיע"><Compass className="h-3 w-3" aria-hidden />{originOf(a)}</span>
                  {officeOf(a.id) && <span className="min-w-0 truncate">{officeOf(a.id)}</span>}
                </span>
              </span>
            </button>
          </div>
          {suggestion(s, female) && !a.is_suspended && <div className="mx-2.5 mt-2 flex items-center gap-2 rounded-lg bg-muted/50 px-2 py-1.5 text-xs">
            <Lightbulb className="h-3.5 w-3.5 shrink-0 text-warning" aria-hidden />
            <span className="min-w-0 flex-1">{lastNudge ? `תזכורת נשלחה ${ago(lastNudge.created_at)}` : suggestion(s, female)}</span>
            {phone && <Button size="sm" className="h-7 shrink-0 bg-success px-2.5 text-xs text-success-foreground hover:bg-success/90" onClick={() => setNudge({ account: a, text: nudgeText(s, a, adminFirst, credits) })}>{lastNudge ? 'שוב' : 'תזכורת'}</Button>}
          </div>}
          <div className="flex items-center gap-1.5 overflow-x-auto px-2.5 pb-2.5 pt-2" role="toolbar" aria-label={`פעולות מהירות עבור ${name}`}>
            <button type="button" className={`${iconBtn} bg-[#25D366]/15 text-[#128C7E]`} disabled={!phone} title="שיחת וואטסאפ" aria-label={`וואטסאפ אל ${name}`} onClick={() => setNudge({ account: a, text: nudgeText(s, a, adminFirst, credits) })}><WhatsAppIcon className="h-4 w-4" /></button>
            <a className={`${iconBtn} bg-sky-500/15 text-sky-600 ${phone ? '' : 'pointer-events-none opacity-40'}`} href={phone ? `tel:+${phone}` : undefined} title="התקשרות" aria-label={`התקשרות אל ${name}`}><Phone className="h-4 w-4" /></a>
            <button type="button" className={`${iconBtn} bg-amber-500/15 text-amber-600`} title="הוספת הערה" aria-label={`הערה על ${name}`} onClick={() => setNote({ account: a, text: '' })}><StickyNote className="h-4 w-4" /></button>
            <button type="button" className={`${iconBtn} bg-primary/10 text-primary`} title="כניסה למרחב העבודה" aria-label={`כניסה למרחב העבודה של ${name}`} onClick={() => void enter(a.id)}><LogIn className="h-4 w-4" /></button>
            <button type="button" className={`${iconBtn} bg-violet-500/15 text-violet-600`} title="מעקב פעילות" aria-label={`מעקב פעילות של ${name}`} onClick={() => onActivity(a)}><Activity className="h-4 w-4" /></button>
            <button type="button" className={`${iconBtn} bg-muted text-foreground/80`} title="כרטיס CRM" aria-label={`כרטיס CRM של ${name}`} onClick={() => onOpenCrm(a)}><IdCard className="h-4 w-4" /></button>
            <button type="button" className={`${iconBtn} bg-muted text-foreground/80`} title="עריכת פרטים" aria-label={`עריכת ${name}`} onClick={() => onEdit(a)}><Pencil className="h-4 w-4" /></button>
            <DropdownMenu>
              <DropdownMenuTrigger asChild><button type="button" className={`${iconBtn} ms-auto text-muted-foreground hover:bg-muted`} title="עוד" aria-label={`עוד פעולות עבור ${name}`}><MoreVertical className="h-4 w-4" /></button></DropdownMenuTrigger>
              <DropdownMenuContent align="start" className="min-w-44 text-right">
                <DropdownMenuItem className="gap-2" onSelect={() => onToggleSuspend(a)}>{a.is_suspended ? <CircleCheck className="h-4 w-4" /> : <Ban className="h-4 w-4" />}{a.is_suspended ? 'הפעלת החשבון' : 'השהיית החשבון'}</DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem className="gap-2 text-destructive focus:text-destructive" disabled={!canDelete(a.id)} onSelect={() => onDelete(a)}><Trash2 className="h-4 w-4" />מחיקת משתמש</DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
          {open && <div className="border-t border-border/60">
            <div className="flex flex-wrap items-center gap-2 px-3 pt-3">{renderControls(a)}</div>
            {myNotes.length > 0 && <ul className="mx-3 mt-3 space-y-1 rounded-lg bg-amber-500/10 p-2 text-xs">
              {myNotes.slice(0, 3).map((n, i) => <li key={i} className="flex gap-2"><StickyNote className="mt-0.5 h-3 w-3 shrink-0 text-amber-600" aria-hidden /><span className="min-w-0 flex-1 whitespace-pre-line break-words">{n.content}</span><span className="shrink-0 text-muted-foreground">{ago(n.created_at)}</span></li>)}
            </ul>}
            <SignupDetails account={{ ...a, last_sign_in_at: signedIn ?? undefined }} name={name} office={officeOf(a.id)} role={roleLabel(a.id)} counts={{ listings_count: listings(a.id), buyers_count: buyersOf(a.id) }} onOpenCrm={() => onOpenCrm(a)} />
          </div>}
        </li>;
      })}
    </ul>
    {visible.length > limit && <Button variant="outline" className="w-full" onClick={() => setLimit(limit + 30)}>הצגת עוד {Math.min(30, visible.length - limit)} מתוך {visible.length - limit}</Button>}

    <Dialog open={!!note} onOpenChange={o => { if (!o && !saveNote.isPending) setNote(null); }}>
      <DialogContent dir="rtl" className="max-w-md text-right">
        <DialogHeader className="text-right"><DialogTitle>הערה על {note?.account.full_name?.trim() || 'המשתמש'}</DialogTitle></DialogHeader>
        <Textarea autoFocus rows={4} value={note?.text ?? ''} onChange={e => note && setNote({ ...note, text: e.target.value })} aria-label="תוכן ההערה" />
        <DialogFooter className="flex-row justify-between gap-2 sm:justify-between">
          <Button variant="outline" disabled={saveNote.isPending} onClick={() => setNote(null)}>ביטול</Button>
          <Button className="bg-success text-success-foreground hover:bg-success/90" disabled={!note?.text.trim() || saveNote.isPending} onClick={() => note && saveNote.mutate({ account: note.account, text: note.text.trim(), kind: 'note' })}>{saveNote.isPending ? 'שומרת…' : 'שמירת הערה אחת'}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>

    <Dialog open={!!nudge} onOpenChange={o => { if (!o) setNudge(null); }}>
      <DialogContent dir="rtl" className="max-w-md text-right">
        <DialogHeader className="text-right"><DialogTitle>הודעת וואטסאפ אל {firstName(nudge?.account.full_name) || 'המשתמש'}</DialogTitle></DialogHeader>
        <p className="text-xs text-muted-foreground">ההודעה תיפתח בוואטסאפ שלך, ותישלח רק כשתלחץ שליחה שם. אפשר לערוך אותה כאן.</p>
        <Textarea rows={6} value={nudge?.text ?? ''} onChange={e => nudge && setNudge({ ...nudge, text: e.target.value })} aria-label="תוכן ההודעה" />
        <DialogFooter className="flex-row justify-between gap-2 sm:justify-between">
          <Button variant="outline" onClick={() => setNudge(null)}>ביטול</Button>
          <Button className="bg-success text-success-foreground hover:bg-success/90" disabled={!nudge?.text.trim()} onClick={() => {
            if (!nudge) return;
            const phone = intlPhone(nudge.account.phone);
            window.open(`https://wa.me/${phone}?text=${encodeURIComponent(nudge.text.trim())}`, '_blank', 'noopener');
            saveNote.mutate({ account: nudge.account, text: nudge.text.trim(), kind: 'nudge' });
            setNudge(null);
          }}><WhatsAppIcon className="h-4 w-4" />פתיחה בוואטסאפ (הודעה אחת)</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  </section>;
}
