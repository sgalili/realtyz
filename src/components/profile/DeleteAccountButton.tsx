import { useState } from 'react';
import { Trash2, Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { Checkbox } from '@/components/ui/checkbox';
import { Label } from '@/components/ui/label';

const ERR: Record<string, string> = { wrong_code: 'קוד שגוי', code_expired: 'הקוד פג תוקף, שלחו קוד חדש', send_failed: 'לא הצלחנו לשלוח קוד לוואטסאפ או לאימייל שלכם. נסו שוב מאוחר יותר.', rate_limited: 'המתינו דקה לפני שליחת קוד נוסף', super_admin_cannot_self_delete: 'לא ניתן למחוק חשבון מנהל על' };

/** Icon-only permanent account deletion with WhatsApp + email code confirmation. */
export function DeleteAccountButton({ showLabel = false }: { showLabel?: boolean }) {
  const [open, setOpen] = useState(false);
  const [sent, setSent] = useState(false);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [acknowledged, setAcknowledged] = useState(false);
  const [channels, setChannels] = useState<string[]>([]);
  const call = async (body: Record<string, unknown>) => {
    const { data, error } = await supabase.functions.invoke('account-self-delete', { body });
    const ctx = (error as { context?: Response } | null)?.context;
    const payload = data ?? (ctx ? await ctx.json().catch(() => ({})) : {});
    if (payload?.error || error) throw new Error(ERR[payload?.error] ?? 'הפעולה נכשלה');
    return payload;
  };
  const send = async () => {
    setBusy(true);
    try { const result = await call({ action: 'send' }); setChannels(result.sent ?? []); setSent(true); }
    catch (e) { toast.error((e as Error).message); } finally { setBusy(false); }
  };
  const confirm = async () => {
    setBusy(true);
    try { await call({ action: 'confirm', code }); await Promise.race([supabase.auth.signOut({ scope: 'local' }), new Promise(r => window.setTimeout(r, 2000))]).catch(() => undefined); window.location.replace('/'); }
    catch (e) { toast.error((e as Error).message); setBusy(false); }
  };
  return <>
    <Button type="button" variant="outline" size={showLabel ? 'lg' : 'icon'} className={`${showLabel ? 'w-full gap-2 text-base' : 'h-11 w-11 shrink-0'} border-destructive/30 text-destructive hover:bg-destructive/10`} aria-label={showLabel ? 'מחיקת חשבון' : 'מחיקת החשבון'} title="מחיקת החשבון" onClick={() => { setOpen(true); setSent(false); setCode(''); setAcknowledged(false); setChannels([]); }}>
      <Trash2 className="h-4 w-4" />
      {showLabel && 'מחיקת חשבון'}
    </Button>
    <Dialog open={open} onOpenChange={(o) => { if (!busy) setOpen(o); }}>
      <DialogContent dir="rtl" className="w-[calc(100%-2rem)] max-w-sm text-right">
        <DialogHeader className="text-right">
          <DialogTitle>למחוק את החשבון לצמיתות?</DialogTitle>
          <DialogDescription>החשבון והנתונים הפעילים שלכם יימחקו לצמיתות. לא ניתן לבטל את המחיקה. רשומת זיהוי מוגנת תישמר לעיון מנהל העל בלבד. ננסה לשלוח קוד בוואטסאפ ובאימייל אמיתי המשויך לחשבון.</DialogDescription>
        </DialogHeader>
        {sent && <>
          <p role="status" className="text-sm">{channels.includes('whatsapp') ? 'קוד נשלח בוואטסאפ.' : ''} {channels.includes('email') ? 'קוד הועבר לשליחה באימייל.' : ''} הקוד תקף עשר דקות.</p>
          <Input aria-label="קוד אימות למחיקת החשבון" autoComplete="one-time-code" inputMode="numeric" dir="ltr" maxLength={6} placeholder="קוד אימות" value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))} />
          <div className="flex items-start gap-2"><Checkbox id="delete-account-ack" checked={acknowledged} disabled={busy} onCheckedChange={v => setAcknowledged(v === true)} /><Label htmlFor="delete-account-ack" className="leading-relaxed">ברור לי שהמחיקה סופית ולא ניתנת לביטול.</Label></div>
          <Button variant="link" disabled={busy} onClick={() => void send()}>שליחת קוד מחדש</Button>
        </>}
        <div className="flex items-center justify-between gap-3">
          <Button variant="outline" disabled={busy} onClick={() => setOpen(false)}>ביטול</Button>
          {sent
            ? <Button variant="destructive" disabled={busy || code.length !== 6 || !acknowledged} onClick={() => void confirm()}>{busy && <Loader2 className="h-4 w-4 animate-spin" />}מחיקה סופית</Button>
            : <Button variant="destructive" disabled={busy} onClick={() => void send()}>{busy && <Loader2 className="h-4 w-4 animate-spin" />}מחיקת החשבון ושליחת קוד</Button>}
        </div>
      </DialogContent>
    </Dialog>
  </>;
}
