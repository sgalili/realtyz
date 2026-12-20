import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Ban, Loader2, Trash2, UserX } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { supabase } from '@/integrations/supabase/client';
import { formatPhoneDisplay } from '@/lib/formatPhone';

export type BlockedContact = { item_key: string; user_id: string | null; full_name: string | null; phone: string | null; reason: string; source_text: string | null; created_at: string; account_exists: boolean };

const CONFIRMATION = 'המשתמש ביקש במפורש, בכתב ובהקלטה, לחזור לרשימת התפוצה';
const REASON: Record<string, string> = { removal_request: 'ביקש הסרה', deleted: 'נמחק מהמערכת', declined: 'ענה בשלילה, הפנייה הופסקה' };

/** Everyone on the removal list or whose outreach stopped after a "no", newest first. */
export function useBlockedContacts(enabled = true) {
  return useQuery({
    queryKey: ['admin-blocked-contacts'], enabled, staleTime: 30_000, retry: false,
    queryFn: async () => { const { data, error } = await (supabase.rpc as any)('super_admin_blocked_contacts'); if (error) throw error; return (data ?? []) as BlockedContact[]; },
  });
}

export function BlockedContactsList() {
  const blocked = useBlockedContacts();
  if (blocked.isLoading) return <p className="py-6 text-center text-sm text-muted-foreground">טוענת…</p>;
  if (blocked.isError) return <p className="py-6 text-center text-sm text-destructive">טעינת החסומים נכשלה</p>;
  const rows = blocked.data ?? [];
  if (!rows.length) return <p className="py-6 text-center text-sm text-muted-foreground">אין חסומים</p>;
  return <ul className="space-y-2">{rows.map(r => <BlockedRow key={r.item_key} row={r} />)}</ul>;
}

function BlockedRow({ row }: { row: BlockedContact }) {
  const qc = useQueryClient();
  const [confirming, setConfirming] = useState(false);
  const [checked, setChecked] = useState(false);
  const restore = useMutation({
    mutationFn: async () => { const { error } = await (supabase.rpc as any)('super_admin_restore_blocked', { _item: row.item_key, _confirmation: CONFIRMATION }); if (error) throw error; },
    onSuccess: () => {
      toast.success('שוחזר לרשימת התפוצה');
      for (const k of ['admin-blocked-contacts', 'contact-suppressions', 'admin-declined-brokers', 'admin-broker-reply-signals']) void qc.invalidateQueries({ queryKey: [k] });
    },
    onError: (e: Error) => toast.error(e.message),
  });
  const Icon = row.reason === 'deleted' ? Trash2 : row.reason === 'declined' ? UserX : Ban;
  const when = new Date(row.created_at).toLocaleString('he-IL', { day: 'numeric', month: 'numeric', year: '2-digit', hour: '2-digit', minute: '2-digit' });
  return <li className="space-y-1.5 rounded-xl border bg-card px-3 py-2 text-sm">
    <div className="flex items-center gap-2">
      <Icon className="h-4 w-4 shrink-0 text-destructive" aria-hidden />
      <b className="min-w-0 flex-1 truncate">{row.full_name || 'ללא שם'}</b>
      {row.phone && <span dir="ltr" className="shrink-0 tabular-nums text-muted-foreground">{formatPhoneDisplay(row.phone)}</span>}
    </div>
    <p className="text-xs text-muted-foreground">{REASON[row.reason] ?? 'הוסר מרשימת התפוצה'} · {when}{row.source_text ? <> · "{row.source_text}"</> : null}</p>
    {!confirming ? <div className="flex justify-end"><Button size="sm" variant="outline" className="h-7 px-2 text-xs" onClick={() => setConfirming(true)}>שחזור</Button></div>
      : <div className="space-y-2 rounded-md bg-muted/50 p-2 text-xs">
        <label className="flex items-start gap-2"><Checkbox checked={checked} onCheckedChange={v => setChecked(v === true)} className="mt-0.5" /><span>{CONFIRMATION}</span></label>
        <div className="flex justify-end gap-1">
          <Button size="sm" variant="ghost" className="h-7 px-2 text-xs" onClick={() => { setConfirming(false); setChecked(false); }}>ביטול</Button>
          <Button size="sm" className="h-7 bg-success px-2 text-xs text-success-foreground hover:bg-success/90" disabled={!checked || restore.isPending} onClick={() => restore.mutate()}>{restore.isPending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : 'שחזור (1)'}</Button>
        </div>
      </div>}
  </li>;
}
