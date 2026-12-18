import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { FlaskConical, Activity, Building2, CreditCard, Megaphone, UserPlus, Users, Zap } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import ritaAvatar from '@/assets/rita-avatar.jpg';
import { RitaReplayDialog } from './RitaReplayDialog';
import { fmtCredits, ilsToCredits } from '@/lib/credits';

export type ActivityRow = { at: string; kind: string; title: string; detail: string | null };

const CREDIT_TYPES: Record<string, string> = {
  manual_adjustment: 'עדכון יתרה', launch_bonus: 'מתנת השקה', referral_reward: 'תגמול הפניה', affiliate_lead_reward: 'תגמול שותפים',
  affiliate_lead_charge: 'חיוב ליד', topup: 'טעינה', purchase: 'רכישה', usage: 'שימוש', charge: 'חיוב', refund: 'החזר',
};
/** Long decimals ("5.0000000000000000") become at most two digits, without trailing zeros; wallet types read in Hebrew. */
const LEAD_CATEGORY_HE: Record<string, string> = { broker: 'מתווך', buyer: 'קונה', seller: 'מוכר', renter: 'שוכר', tenant: 'שוכר', landlord: 'משכיר', owner: 'בעל נכס', investor: 'משקיע', other: 'אחר' };

export function tidyDetail(kind: string, text: string) {
  const plain = text.replace(/\[([^\]]+)\]\([^)]*\)/g, '$1');
  const words = kind === 'lead' ? plain.replace(/\b(broker|buyer|seller|renter|tenant|landlord|owner|investor|other)\b/g, w => LEAD_CATEGORY_HE[w] ?? w) : plain;
  const numbers = words.replace(/-?\d+\.\d+/g, n => Number(n).toLocaleString('he-IL', { maximumFractionDigits: 2 }));
  return kind === 'credit' ? creditLine(numbers) : numbers;
}

/** Wallet rows in credits only: "manual_adjustment · 1.25 ₪ · 5 קרדיטי בונוס יומי" reads "5 קרדיטי בונוס יומי". */
function creditLine(text: string) {
  const parts = text.split(' · ').map(p => p.trim()).filter(Boolean);
  const type = parts[0] && /^[a-z_]+$/.test(parts[0]) ? parts.shift()! : '';
  const label = type ? CREDIT_TYPES[type] ?? type : '';
  const shekel = parts.findIndex(p => /₪/.test(p));
  const ils = shekel >= 0 ? Number(parts[shekel].replace(/[^\d.-]/g, '').replace(/^-?$/, '')) : NaN;
  if (shekel >= 0) parts.splice(shekel, 1);
  const note = parts.join(' · ');
  const credits = Number.isFinite(ils) ? fmtCredits(Math.abs(ilsToCredits(ils))) : '';
  // A note that already names the credits says it all; otherwise the type and the amount in credits.
  if (note && /קרדיט/.test(note)) return type && type !== 'manual_adjustment' ? `${label} · ${note}` : note;
  return [type === 'manual_adjustment' ? '' : label, credits, note].filter(Boolean).join(' · ');
}

/** Activity titles saved in English by older code, in Hebrew. */
const TITLE_HE: Record<string, string> = { note: 'הערה', crm_import_task: 'מטלה', task: 'מטלה', reminder: 'תזכורת', call: 'שיחה', log_call: 'תיעוד שיחה', tour: 'סיור', meeting: 'פגישה', whatsapp: 'וואטסאפ', email: 'אימייל', sms: 'SMS' };
export const titleHe = (title: string) => TITLE_HE[title] ?? title;

const KIND_ICON: Record<string, typeof Activity> = {
  signup: UserPlus, listing: Building2, lead: Users, campaign: Megaphone, credit: CreditCard, action: Zap,
};

const FILTERS: [string, string, string[]][] = [
  ['all', 'הכל', []],
  ['rita', 'ריטה', ['rita_user', 'rita_reply']],
  ['work', 'נכסים ולקוחות', ['listing', 'lead']],
  ['campaign', 'קמפיינים', ['campaign']],
  ['credit', 'ארנק', ['credit']],
  ['action', 'פעולות', ['action', 'signup']],
];

const when = (iso: string) => new Date(iso).toLocaleString('he-IL', { day: '2-digit', month: '2-digit', year: '2-digit', hour: '2-digit', minute: '2-digit' });

/** The same message saved twice (two channels, a retry) shows once: same kind and text within two minutes. */
export function dedupeActivity(rows: ActivityRow[]): ActivityRow[] {
  const out: ActivityRow[] = [];
  for (const row of rows) {
    const text = (row.detail ?? '').trim();
    const twin = out.find(o => o.kind === row.kind && (o.detail ?? '').trim() === text && Math.abs(Date.parse(o.at) - Date.parse(row.at)) < 120_000);
    if (!twin) out.push(row);
  }
  return out;
}

export function useUserActivity(userId: string | null | undefined) {
  return useQuery({
    queryKey: ['super-admin-user-activity', userId],
    enabled: !!userId,
    queryFn: async () => {
      const { data, error } = await (supabase.rpc as any)('super_admin_user_activity', { _user_id: userId, _limit: 500 });
      if (error) throw error;
      return dedupeActivity((data ?? []) as ActivityRow[]);
    },
  });
}

/** A single icon button that opens the account's full activity: Rita chats, properties, clients, campaigns, wallet and actions. */
export function UserActivityButton({ userId, name, avatarUrl, onOpen }: { userId: string; name: string; avatarUrl?: string | null; onOpen: (target: { id: string; name: string; avatarUrl?: string | null }) => void }) {
  return <Button type="button" size="icon" variant="ghost" className="h-8 w-8 text-primary" aria-label={`מעקב פעילות של ${name}`} title="מעקב פעילות" onClick={(e) => { e.stopPropagation(); onOpen({ id: userId, name, avatarUrl }); }}><Activity className="h-4 w-4" /></Button>;
}

export function UserActivityDialog({ target, onClose }: { target: { id: string; name: string; avatarUrl?: string | null } | null; onClose: () => void }) {
  const feed = useUserActivity(target?.id);
  const [replay, setReplay] = useState(false);
  return <><Dialog open={!!target} onOpenChange={(open) => { if (!open) onClose(); }}>
    <DialogContent dir="rtl" className="flex max-h-[calc(100dvh-2rem)] w-[calc(100%-1.5rem)] max-w-xl flex-col overflow-hidden text-right">
      <DialogHeader className="text-right"><DialogTitle className="flex items-center gap-2"><Activity className="h-5 w-5 text-primary" />מעקב פעילות: {target?.name}</DialogTitle></DialogHeader>
      {/* Manual only: it runs every message through Rita again, which costs AI calls, so an icon and not a background job. */}
    <Button variant="outline" size="icon" className="h-8 w-8 self-start" aria-label="בדיקה חוזרת של השיחות עם ריטה" title="בדיקה חוזרת של השיחות עם ריטה" onClick={() => setReplay(true)}><FlaskConical className="h-4 w-4" /></Button>
      <ActivityFeed rows={feed.data} loading={feed.isLoading} failed={feed.isError} userName={target?.name ?? ''} userAvatar={target?.avatarUrl} />
    </DialogContent>
  </Dialog>
  <RitaReplayDialog target={replay && target ? { id: target.id, name: target.name } : null} onClose={() => setReplay(false)} /></>;
}

export function ActivityFeed({ rows, loading, failed, userName, userAvatar, userGender, className, chainScroll }: { rows?: ActivityRow[]; loading: boolean; failed: boolean; userName: string; userAvatar?: string | null; userGender?: string | null; className?: string; chainScroll?: boolean }) {
  const f = userGender === 'female';
  const [filter, setFilter] = useState('all');
  if (loading) return <p role="status" className="py-6 text-center text-sm text-muted-foreground">טוען פעילות…</p>;
  if (failed) return <p role="alert" className="py-6 text-center text-sm text-destructive">טעינת הפעילות נכשלה</p>;
  const all = rows ?? [];
  const kinds = FILTERS.find(([key]) => key === filter)?.[2] ?? [];
  const shown = kinds.length ? all.filter(row => kinds.includes(row.kind)) : all;
  return <div className={`flex min-h-0 flex-1 flex-col gap-2 ${className ?? ''}`}>
    <div role="tablist" aria-label="סוג פעילות" className="flex flex-wrap gap-1">
      {FILTERS.map(([key, label, k]) => {
        const count = k.length ? all.filter(row => k.includes(row.kind)).length : all.length;
        return <Button key={key} role="tab" aria-selected={filter === key} type="button" size="sm" variant={filter === key ? 'default' : 'outline'} className="h-7 px-2 text-xs" onClick={() => setFilter(key)}>{label} ({count})</Button>;
      })}
    </div>
    {!shown.length ? <p className="py-6 text-center text-sm text-muted-foreground">אין פעילות להצגה</p> : <ol className={`min-h-0 flex-1 space-y-2 overflow-y-auto pe-1 ${chainScroll ? 'overscroll-auto' : 'overscroll-contain'}`}>
      {shown.map((row, i) => {
        const Icon = KIND_ICON[row.kind] ?? Activity;
        const face = row.kind === 'rita_reply' ? ritaAvatar : row.kind === 'rita_user' ? userAvatar : null;
        const initial = (userName || '?').trim().charAt(0);
        return <li key={`${row.at}:${i}`} className="flex gap-2 rounded-lg border border-border/60 p-2">
          {row.kind === 'rita_reply' || row.kind === 'rita_user'
            ? face ? <img src={face} alt={row.kind === 'rita_reply' ? 'ריטה' : userName} className="mt-0.5 h-7 w-7 shrink-0 rounded-full object-cover" /> : <span aria-hidden className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-muted text-xs font-bold text-muted-foreground">{initial}</span>
            : <Icon className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden />}
          <div className="min-w-0 flex-1">
            <p className="flex flex-wrap items-baseline justify-between gap-x-2 text-sm font-semibold"><span>{row.kind === 'rita_user' && userName ? `${userName}: ${row.title === 'שאל את ריטה' ? (f ? 'שאלה את ריטה' : 'שאל את ריטה') : (f ? 'כתבה לריטה' : 'כתב לריטה')}` : titleHe(row.title)}</span><span className="text-[11px] font-normal text-muted-foreground" dir="ltr">{when(row.at)}</span></p>
            {row.detail && <p className="whitespace-pre-wrap break-words text-xs text-muted-foreground">{tidyDetail(row.kind, row.detail)}</p>}
          </div>
        </li>;
      })}
    </ol>}
  </div>;
}
