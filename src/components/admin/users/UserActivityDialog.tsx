import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Activity, Bot, Building2, CreditCard, Megaphone, MessageCircle, UserPlus, Users, Zap } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';

type ActivityRow = { at: string; kind: string; title: string; detail: string | null };

const KIND_ICON: Record<string, typeof Activity> = {
  signup: UserPlus, rita_user: MessageCircle, rita_reply: Bot, listing: Building2, lead: Users,
  campaign: Megaphone, credit: CreditCard, action: Zap,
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

/** A single icon button that opens the account's full activity: Rita chats, properties, clients, campaigns, wallet and actions. */
export function UserActivityButton({ userId, name, onOpen }: { userId: string; name: string; onOpen: (target: { id: string; name: string }) => void }) {
  return <Button type="button" size="icon" variant="ghost" className="h-8 w-8 text-primary" aria-label={`מעקב פעילות של ${name}`} title="מעקב פעילות" onClick={(e) => { e.stopPropagation(); onOpen({ id: userId, name }); }}><Activity className="h-4 w-4" /></Button>;
}

export function UserActivityDialog({ target, onClose }: { target: { id: string; name: string } | null; onClose: () => void }) {
  const feed = useQuery({
    queryKey: ['super-admin-user-activity', target?.id],
    enabled: !!target,
    queryFn: async () => {
      const { data, error } = await (supabase.rpc as any)('super_admin_user_activity', { _user_id: target!.id, _limit: 500 });
      if (error) throw error;
      return (data ?? []) as ActivityRow[];
    },
  });
  return <Dialog open={!!target} onOpenChange={(open) => { if (!open) onClose(); }}>
    <DialogContent dir="rtl" className="flex max-h-[calc(100dvh-2rem)] w-[calc(100%-1.5rem)] max-w-xl flex-col overflow-hidden text-right">
      <DialogHeader className="text-right"><DialogTitle className="flex items-center gap-2"><Activity className="h-5 w-5 text-primary" />מעקב פעילות: {target?.name}</DialogTitle></DialogHeader>
      <ActivityFeed rows={feed.data} loading={feed.isLoading} failed={feed.isError} />
    </DialogContent>
  </Dialog>;
}

function ActivityFeed({ rows, loading, failed }: { rows?: ActivityRow[]; loading: boolean; failed: boolean }) {
  if (loading) return <p role="status" className="py-6 text-center text-sm text-muted-foreground">טוען פעילות…</p>;
  if (failed) return <p role="alert" className="py-6 text-center text-sm text-destructive">טעינת הפעילות נכשלה</p>;
  return <FilteredFeed rows={rows ?? []} />;
}


function FilteredFeed({ rows }: { rows: ActivityRow[] }) {
  const [filter, setFilter] = useState('all');
  const kinds = FILTERS.find(([key]) => key === filter)?.[2] ?? [];
  const shown = kinds.length ? rows.filter(row => kinds.includes(row.kind)) : rows;
  return <div className="flex min-h-0 flex-1 flex-col gap-2">
    <div role="tablist" aria-label="סוג פעילות" className="flex flex-wrap gap-1">
      {FILTERS.map(([key, label, k]) => {
        const count = k.length ? rows.filter(row => k.includes(row.kind)).length : rows.length;
        return <Button key={key} role="tab" aria-selected={filter === key} type="button" size="sm" variant={filter === key ? 'default' : 'outline'} className="h-7 px-2 text-xs" onClick={() => setFilter(key)}>{label} ({count})</Button>;
      })}
    </div>
    {!shown.length ? <p className="py-6 text-center text-sm text-muted-foreground">אין פעילות להצגה</p> : <ol className="min-h-0 flex-1 space-y-2 overflow-y-auto pe-1">
      {shown.map((row, i) => {
        const Icon = KIND_ICON[row.kind] ?? Activity;
        return <li key={`${row.at}:${i}`} className="flex gap-2 rounded-lg border border-border/60 p-2">
          <Icon className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden />
          <div className="min-w-0 flex-1">
            <p className="flex flex-wrap items-baseline justify-between gap-x-2 text-sm font-semibold"><span>{row.title}</span><span className="text-[11px] font-normal text-muted-foreground" dir="ltr">{when(row.at)}</span></p>
            {row.detail && <p className="whitespace-pre-wrap break-words text-xs text-muted-foreground">{row.detail}</p>}
          </div>
        </li>;
      })}
    </ol>}
  </div>;
}
