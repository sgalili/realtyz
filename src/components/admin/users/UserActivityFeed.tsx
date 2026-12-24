import { useQuery } from '@tanstack/react-query';
import type { LucideIcon } from 'lucide-react';
import { Activity, Bell, Bot, Building2, CalendarDays, CreditCard, Download, FileCheck2, LogIn, Megaphone, MessageCircle, Phone, Send, Share2, Smartphone, StickyNote, UserPlus, Users } from 'lucide-react';
import { HandSignature } from '@/components/icons/HandSignature';
import { supabase } from '@/integrations/supabase/client';
import { chatDayKey, formatChatDayLabel, formatChatTime } from '@/lib/chatDateDividers';

/** One action of the account: the kind, when, and how many in that hour. Never a client's name, phone or text. */
export type UserActionRow = { at: string; kind: string; n: number };

type Line = { icon: LucideIcon; tone?: string; one: [string, string]; many?: (n: number) => [string, string] };

/** [masculine, feminine]. A count only when the hour held more than one. */
const LINES: Record<string, Line> = {
  signup: { icon: UserPlus, one: ['נרשם למערכת', 'נרשמה למערכת'] },
  first_login: { icon: LogIn, one: ['נכנס לראשונה', 'נכנסה לראשונה'] },
  login: { icon: LogIn, one: ['התחבר למערכת', 'התחברה למערכת'] },
  listing_manual: { icon: Building2, one: ['הוסיף נכס', 'הוסיפה נכס'], many: n => [`הוסיף ${n} נכסים`, `הוסיפה ${n} נכסים`] },
  listing_yad2: { icon: Download, one: ['ייבא נכס מיד2', 'ייבאה נכס מיד2'], many: n => [`ייבא ${n} נכסים מיד2`, `ייבאה ${n} נכסים מיד2`] },
  listing_import: { icon: Download, one: ['ייבא נכס', 'ייבאה נכס'], many: n => [`ייבא ${n} נכסים`, `ייבאה ${n} נכסים`] },
  lead: { icon: Users, one: ['הוסיף לקוח', 'הוסיפה לקוח'], many: n => [`הוסיף ${n} לקוחות`, `הוסיפה ${n} לקוחות`] },
  lead_import: { icon: Users, one: ['ייבא לקוח', 'ייבאה לקוח'], many: n => [`ייבא ${n} לקוחות`, `ייבאה ${n} לקוחות`] },
  task: { icon: Bell, tone: 'text-purple-600', one: ['הוסיף מטלה', 'הוסיפה מטלה'], many: n => [`הוסיף ${n} מטלות`, `הוסיפה ${n} מטלות`] },
  scheduled_post: { icon: Share2, one: ['תזמן פוסט ברשתות', 'תזמנה פוסט ברשתות'], many: n => [`תזמן ${n} פוסטים ברשתות`, `תזמנה ${n} פוסטים ברשתות`] },
  broadcast: { icon: Send, one: ['תזמן הפצה', 'תזמנה הפצה'], many: n => [`תזמן ${n} הפצות`, `תזמנה ${n} הפצות`] },
  campaign: { icon: Megaphone, one: ['הפעיל קמפיין', 'הפעילה קמפיין'], many: n => [`הפעיל ${n} קמפיינים`, `הפעילה ${n} קמפיינים`] },
  signature_sent: { icon: HandSignature, one: ['שלח מסמך לחתימה', 'שלחה מסמך לחתימה'], many: n => [`שלח ${n} מסמכים לחתימה`, `שלחה ${n} מסמכים לחתימה`] },
  signature_signed: { icon: FileCheck2, one: ['מסמך ששלח נחתם', 'מסמך ששלחה נחתם'], many: n => [`${n} מסמכים ששלח נחתמו`, `${n} מסמכים ששלחה נחתמו`] },
  whatsapp_connected: { icon: Smartphone, one: ['חיבר הוואטסאפ שלי', 'חיברה הוואטסאפ שלי'] },
  message: { icon: MessageCircle, one: ['שלח הודעה ללקוח', 'שלחה הודעה ללקוח'], many: n => [`שלח ${n} הודעות ללקוחות`, `שלחה ${n} הודעות ללקוחות`] },
  meeting: { icon: CalendarDays, one: ['קבע פגישה', 'קבעה פגישה'], many: n => [`קבע ${n} פגישות`, `קבעה ${n} פגישות`] },
  tour: { icon: CalendarDays, one: ['קבע סיור בנכס', 'קבעה סיור בנכס'], many: n => [`קבע ${n} סיורים בנכסים`, `קבעה ${n} סיורים בנכסים`] },
  note: { icon: StickyNote, one: ['כתב הערה', 'כתבה הערה'], many: n => [`כתב ${n} הערות`, `כתבה ${n} הערות`] },
  call: { icon: Phone, one: ['תיעד שיחה', 'תיעדה שיחה'], many: n => [`תיעד ${n} שיחות`, `תיעדה ${n} שיחות`] },
  rita: { icon: Bot, one: ['כתב לריטה', 'כתבה לריטה'], many: n => [`כתב ${n} הודעות לריטה`, `כתבה ${n} הודעות לריטה`] },
  credit_purchase: { icon: CreditCard, one: ['רכש קרדיטים', 'רכשה קרדיטים'] },
};

export function actionTitle(row: UserActionRow, female: boolean): string {
  const line = LINES[row.kind];
  if (!line) return female ? 'ביצעה פעולה' : 'ביצע פעולה';
  const pair = row.n > 1 && line.many ? line.many(row.n) : line.one;
  return pair[female ? 1 : 0];
}

export function useUserActions(userId: string | null | undefined) {
  return useQuery({
    queryKey: ['super-admin-user-actions', userId],
    enabled: !!userId,
    staleTime: 60_000,
    queryFn: async () => {
      const { data, error } = await (supabase.rpc as any)('super_admin_user_actions', { _user_id: userId, _days: 365 });
      if (error) throw error;
      return ((data ?? []) as UserActionRow[])
        .filter(row => row.at)
        .sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
    },
  });
}

/** Newest first, a header per Israel calendar day. */
export function groupByDay(rows: UserActionRow[]): { key: string; label: string; rows: UserActionRow[] }[] {
  const days: { key: string; label: string; rows: UserActionRow[] }[] = [];
  for (const row of rows) {
    const key = chatDayKey(row.at) ?? '';
    const last = days[days.length - 1];
    if (last && last.key === key) last.rows.push(row);
    else days.push({ key, label: formatChatDayLabel(row.at), rows: [row] });
  }
  return days;
}

/** What the account itself did in the system, inline in the user card. Actions only: no client details and no Rita chat text. */
export function UserActivityFeed({ userId, gender, className }: { userId: string; gender?: string | null; className?: string }) {
  const female = gender === 'female';
  const feed = useUserActions(userId);
  if (feed.isLoading) return <p role="status" className={`py-3 text-center text-xs text-muted-foreground ${className ?? ''}`}>טוענת…</p>;
  if (feed.isError) return <p role="alert" className={`py-3 text-center text-xs text-destructive ${className ?? ''}`}>טעינת הפעולות נכשלה</p>;
  const days = groupByDay(feed.data ?? []);
  if (!days.length) return <p className={`py-3 text-center text-xs text-muted-foreground ${className ?? ''}`}>עוד אין פעולות</p>;
  return <div dir="rtl" className={`max-h-72 overflow-y-auto overscroll-contain pe-1 text-right ${className ?? ''}`}>
    {days.map(day => <section key={day.key} aria-label={day.label} className="mb-2 last:mb-0">
      <h4 className="sticky top-0 z-[1] bg-background/95 py-0.5 text-[11px] font-semibold text-muted-foreground">{day.label}</h4>
      <ol className="space-y-0.5">
        {day.rows.map((row, i) => {
          const line = LINES[row.kind];
          const Icon = line?.icon ?? Activity;
          return <li key={`${row.at}:${row.kind}:${i}`} className="flex items-center gap-2 py-0.5 text-xs">
            <Icon className={`h-3.5 w-3.5 shrink-0 ${line?.tone ?? 'text-muted-foreground'}`} aria-hidden />
            <span className="min-w-0 flex-1 truncate">{actionTitle(row, female)}</span>
            <span className="shrink-0 text-[11px] tabular-nums text-muted-foreground" dir="ltr">{formatChatTime(row.at)}</span>
          </li>;
        })}
      </ol>
    </section>)}
  </div>;
}
