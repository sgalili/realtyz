import { useEffect, useRef } from 'react';
import { UserPlus } from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import { markSignupsSeen, readSignupsSeenAt } from '@/lib/adminSignupsSeen';
import { UserActivityButton } from './UserActivityDialog';

type Account = { id: string; full_name: string | null; email: string | null; phone: string | null; created_at: string };

const when = (iso: string) => new Date(iso).toLocaleString('he-IL', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });

/** Above the users table: who signed up since the last visit (or the latest few), each with a full activity button. */
export function RecentSignupsSummary({ accounts, roleLabel, onOpenActivity, onOpenCrm }: {
  accounts: Account[];
  roleLabel: (id: string) => string;
  onOpenActivity: (target: { id: string; name: string }) => void;
  onOpenCrm: (account: Account) => void;
}) {
  const { user } = useAuth();
  // The comparison point is frozen on entry; the visit itself becomes the next comparison point.
  const since = useRef(readSignupsSeenAt(user?.id));
  useEffect(() => { if (user?.id) markSignupsSeen(user.id); }, [user?.id]);
  const sorted = [...accounts].sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at));
  const fresh = sorted.filter(a => Date.parse(a.created_at) > since.current);
  const list = fresh.length ? fresh : sorted.slice(0, 3);
  if (!list.length) return null;
  return <section aria-label="נרשמים אחרונים" className="rounded-xl border border-primary/30 bg-primary/5 p-3" dir="rtl">
    <h2 className="mb-2 flex items-center gap-2 text-sm font-bold">
      <UserPlus className="h-4 w-4 text-primary" aria-hidden />
      {fresh.length ? `${fresh.length} נרשמים חדשים מאז הביקור האחרון` : 'אין נרשמים חדשים מאז הביקור האחרון. אחרונים שנרשמו:'}
    </h2>
    <ul className="max-h-64 space-y-1 overflow-y-auto">
      {list.map(a => {
        const name = a.full_name || a.email || a.phone || 'ללא שם';
        return <li key={a.id} className="flex items-center gap-2 rounded-lg bg-background px-2 py-1.5 text-sm">
          <button type="button" className="min-w-0 flex-1 truncate text-right font-semibold text-primary hover:underline" onClick={() => onOpenCrm(a)}>{name}</button>
          <span className="shrink-0 text-xs text-muted-foreground">{roleLabel(a.id)}</span>
          <span className="shrink-0 text-[11px] text-muted-foreground" dir="ltr">{when(a.created_at)}</span>
          <UserActivityButton userId={a.id} name={name} onOpen={onOpenActivity} />
        </li>;
      })}
    </ul>
  </section>;
}
