import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { CalendarClock, X } from 'lucide-react';
import { toast } from 'sonner';
import { supabase } from '@/integrations/supabase/client';
import { useActiveWorkspaceOwnerId } from '@/hooks/useWorkspace';
import { resolveBuyerLeadKind } from '@/lib/buyerLeadKind';
import { ilsToCredits } from '@/lib/credits';
import { Link } from '@/lib/router-compat';
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '@/components/ui/alert-dialog';

const GREEN = '#16a34a';
const TURQUOISE = '#06b6c4';
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const db = supabase as any;

/** Credits a day for one client, from the live price list (Super Admin edits it). */
export function useDailyScanPrice() {
  return useQuery({
    queryKey: ['action-price', 'daily_buyer_scan'],
    staleTime: 300_000,
    queryFn: async () => {
      const { data } = await db.from('action_pricing').select('price_agorot').eq('action_key', 'daily_buyer_scan').maybeSingle();
      return Math.round(ilsToCredits(Number(data?.price_agorot ?? 50) / 100));
    },
  });
}

/** Switches the daily scan on for these clients: new rows are added, paused or stopped rows start again. */
export async function enableDailyScans(workspaceId: string, leads: { id: string; kind: 'buyer' | 'renter' }[]) {
  for (let i = 0; i < leads.length; i += 500) {
    const part = leads.slice(i, i + 500);
    const inserted = await db.from('lead_daily_scans').upsert(part.map(l => ({ lead_id: l.id, workspace_owner_id: workspaceId, kind: l.kind })), { onConflict: 'lead_id', ignoreDuplicates: true });
    if (inserted.error) throw inserted.error;
    const updated = await db.from('lead_daily_scans').update({ enabled: true, paused_reason: null, updated_at: new Date().toISOString() }).in('lead_id', part.map(l => l.id));
    if (updated.error) throw updated.error;
  }
}

/**
 * The daily scan in the client card, under the matched properties: after the first search it offers
 * the matching rounds (09:00, 13:00 and 18:00) for this client or for all the clients of this kind, at the price list's daily price.
 */
export function DailyScanControl({ leadId, kind }: { leadId: string; kind: 'buyer' | 'renter' }) {
  const workspaceId = useActiveWorkspaceOwnerId();
  const queryClient = useQueryClient();
  const { data: price = 2 } = useDailyScanPrice();
  const [choosing, setChoosing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [confirmStop, setConfirmStop] = useState(false);
  const row = useQuery({
    queryKey: ['lead-daily-scan', leadId],
    enabled: !!workspaceId,
    queryFn: async () => {
      const { data } = await db.from('lead_daily_scans').select('enabled, paused_reason').eq('lead_id', leadId).maybeSingle();
      return (data ?? null) as { enabled: boolean; paused_reason: string | null } | null;
    },
  });
  const sameKind = useQuery({
    queryKey: ['daily-scan-kind-leads', workspaceId, kind],
    enabled: !!workspaceId && choosing,
    queryFn: async () => {
      const { data } = await db.from('leads').select('id, preferences, lead_category').eq('workspace_owner_id', workspaceId).eq('is_demo', false).limit(5000);
      return ((data ?? []) as { id: string; preferences: Record<string, unknown> | null; lead_category: string | null }[])
        .filter(l => resolveBuyerLeadKind(l.preferences?.lead_kind, l.lead_category, undefined) === kind).map(l => l.id);
    },
  });
  const refresh = () => { void queryClient.invalidateQueries({ queryKey: ['lead-daily-scan'] }); };
  const turnOn = async (ids: string[]) => {
    if (!workspaceId || !ids.length) return;
    setBusy(true);
    try { await enableDailyScans(workspaceId, ids.map(id => ({ id, kind }))); toast.success(ids.length > 1 ? `סריקה יומית הופעלה ל${ids.length.toLocaleString('he-IL')} לקוחות` : 'סריקה יומית הופעלה'); setChoosing(false); refresh(); }
    catch { toast.error('הפעלת הסריקה היומית נכשלה'); }
    finally { setBusy(false); }
  };
  const turnOff = async () => {
    setBusy(true);
    const { error } = await db.from('lead_daily_scans').update({ enabled: false, paused_reason: null, updated_at: new Date().toISOString() }).eq('lead_id', leadId);
    setBusy(false);
    if (error) { toast.error('עצירת הסריקה היומית נכשלה'); return; }
    refresh();
  };
  if (!workspaceId || row.isLoading) return null;
  const on = row.data?.enabled === true;
  const noCredits = !on && row.data?.paused_reason === 'no_credits';
  const all = sameKind.data ?? [];
  const plural = kind === 'renter' ? 'השוכרים' : 'הקונים';

  return <div className="space-y-2 rounded-lg border border-border bg-card p-2.5">
    <div className="flex items-center gap-2">
      <CalendarClock className="h-5 w-5 shrink-0" style={{ color: TURQUOISE }} aria-hidden />
      <div className="min-w-0 flex-1 leading-tight">
        <p className="text-sm font-bold">{on ? 'סריקה יומית פעילה' : 'סריקה יומית'}</p>
        <p className="text-xs text-muted-foreground">9:00, 13:00 ו 18:00 · {price} קרדיטים ליום</p>
      </div>
      {on
        ? <button type="button" disabled={busy} onClick={() => setConfirmStop(true)} aria-label="עצירת הסריקה היומית" title="עצירה" className="inline-flex h-8 w-8 items-center justify-center rounded-full text-muted-foreground hover:bg-muted"><X className="h-4 w-4" /></button>
        : !choosing && <button type="button" onClick={() => setChoosing(true)} className="h-9 shrink-0 rounded-lg px-4 text-sm font-bold" style={{ backgroundColor: GREEN, color: '#fff' }}>הפעלה</button>}
    </div>
    {noCredits && <p className="text-xs text-destructive">נעצרה, אין מספיק קרדיטים. <Link to="/wallet?topup=1" className="font-bold underline" style={{ color: '#2563eb' }}>טעינה</Link></p>}
    {choosing && !on && <div className="grid gap-2">
      <button type="button" disabled={busy} onClick={() => turnOn([leadId])} className="h-10 rounded-lg text-sm font-bold" style={{ backgroundColor: GREEN, color: '#fff' }}>ללקוח הזה · {price} קרדיטים ליום</button>
      {all.length > 1 && <button type="button" disabled={busy} onClick={() => turnOn(all)} className="h-10 rounded-lg border border-border text-sm font-semibold hover:bg-muted">לכל {plural} ({all.length.toLocaleString('he-IL')}) · {(price * all.length).toLocaleString('he-IL')} קרדיטים ליום</button>}
      <button type="button" onClick={() => setChoosing(false)} className="text-xs text-muted-foreground underline">לא עכשיו</button>
    </div>}
    <AlertDialog open={confirmStop} onOpenChange={setConfirmStop}>
      <AlertDialogContent dir="rtl">
        <AlertDialogHeader><AlertDialogTitle>לעצור את הסריקה היומית?</AlertDialogTitle><AlertDialogDescription>לא יחפשו יותר נכסים חדשים ללקוח הזה, והחיוב היומי ייפסק.</AlertDialogDescription></AlertDialogHeader>
        <AlertDialogFooter className="gap-2"><AlertDialogAction onClick={() => { void turnOff(); }} style={{ backgroundColor: '#dc2626', color: '#fff' }}>עצירה</AlertDialogAction><AlertDialogCancel>ביטול</AlertDialogCancel></AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  </div>;
}
