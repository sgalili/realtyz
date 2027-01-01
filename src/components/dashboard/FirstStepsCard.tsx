import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Check, Home, Share2, Users, X } from 'lucide-react';
import { useNavigate } from '@/lib/router-compat';
import { supabase } from '@/integrations/supabase/client';
import { OfficialWhatsAppIcon } from '@/components/social/BrandLogo';
import { RitaAvatar } from '@/components/RitaAvatar';
import { useRitaWorkspaceIdentity } from '@/hooks/useRitaWorkspaceIdentity';
import { cn } from '@/lib/utils';

const hiddenKey = (ws: string) => `toraff:first-steps-hidden:${ws}`;
const sharedKey = (ws: string) => `toraff:first-steps-shared:${ws}`;

/** The first three steps of a new account, each with its own button, until all are done (or X).
 *  A broker who just signed in sees what to do first instead of an empty dashboard. */
export function FirstStepsCard({ workspaceId }: { workspaceId: string | null | undefined }) {
  const navigate = useNavigate();
  const { scope } = useRitaWorkspaceIdentity();
  const [hidden, setHidden] = useState(() => { try { return !!workspaceId && localStorage.getItem(hiddenKey(workspaceId)) === '1'; } catch { return false; } });
  const q = useQuery({
    queryKey: ['first-steps', workspaceId], enabled: !!workspaceId && !hidden, staleTime: 60_000,
    queryFn: async () => {
      const db = supabase as any;
      const [ws, personal, leads, sent, listing] = await Promise.all([
        db.from('workspace_whatsapp_settings').select('qr_status').eq('workspace_owner_id', workspaceId).maybeSingle(),
        db.from('personal_whatsapp_accounts').select('qr_status').eq('workspace_owner_id', workspaceId).eq('qr_status', 'connected').limit(1),
        db.from('leads').select('id', { count: 'exact', head: true }).eq('workspace_owner_id', workspaceId),
        db.from('messages').select('id, leads!inner(workspace_owner_id)', { count: 'exact', head: true }).eq('direction', 'outbound').eq('leads.workspace_owner_id', workspaceId),
        db.from('listings').select('id').eq('workspace_owner_id', workspaceId).order('created_at', { ascending: false }).limit(1),
      ]);
      return {
        whatsapp: ws.data?.qr_status === 'connected' || (personal.data?.length ?? 0) > 0,
        clients: leads.count ?? 0,
        sent: (sent.count ?? 0) > 0,
        listingId: (listing.data?.[0]?.id as string | undefined) ?? null,
      };
    },
  });
  if (!workspaceId || hidden || !q.data) return null;
  const shared = (() => { try { return localStorage.getItem(sharedKey(workspaceId)) === '1'; } catch { return false; } })();
  // A broker whose listings are already in starts with a result he can see: his listing, ready to send.
  const shareStep = q.data.listingId ? [{ key: 'share', done: shared || q.data.sent, title: 'שיתוף הנכס שלך', hint: 'עמוד מעוצב עם תמונות, מוכן לשליחה בוואטסאפ', icon: <Share2 className="h-5 w-5" style={{ color: '#ff5fa8' }} />, go: () => { try { localStorage.setItem(sharedKey(workspaceId), '1'); } catch { /* private mode */ } navigate(`/properties/${q.data!.listingId}?share=1`); } }] : [];
  const steps = [
    ...shareStep,
    { key: 'wa', done: q.data.whatsapp, title: 'חיבור וואטסאפ', hint: 'סריקה אחת, וכל השיחות עם הלקוחות נכנסות למערכת', icon: <OfficialWhatsAppIcon size={22} />, go: () => navigate('/profile?tab=connections') },
    { key: 'clients', done: q.data.clients >= 3, title: 'הוספת 3 לקוחות', hint: q.data.clients > 0 ? `יש ${q.data.clients} מתוך 3` : 'ידנית או בייבוא מהטלפון', icon: <Users className="h-5 w-5" style={{ color: '#f97316' }} />, go: () => navigate('/clients/all') },
    { key: 'send', done: q.data.sent, title: 'שליחת נכס ללקוח', hint: 'ריטה מתאימה נכס ושולחת אותו בוואטסאפ', icon: <Home className="h-5 w-5" style={{ color: '#16a34a' }} />, go: () => navigate('/clients/all?view=properties') },
  ];
  const doneCount = steps.filter(s => s.done).length;
  if (doneCount === steps.length) return null;
  const next = steps.find(s => !s.done)!;
  const close = () => { try { localStorage.setItem(hiddenKey(workspaceId), '1'); } catch { /* private mode */ } setHidden(true); };
  const askRita = () => {
    if (!scope) return;
    window.dispatchEvent(new CustomEvent('open-ai-drawer', { detail: { expanded: false } }));
    window.setTimeout(() => window.dispatchEvent(new CustomEvent('rita:send', { detail: { text: `אני חדש במערכת. תעזרי לי עכשיו בצעד: ${next.title}. הסבירי בקצרה מה ללחוץ.`, scope } })), 150);
  };
  return <section dir="rtl" aria-label="צעדים ראשונים" className="relative rounded-2xl border border-border/70 bg-background p-3 shadow-sm sm:p-4">
    <button type="button" onClick={close} aria-label="הסתרה" className="absolute left-2 top-2 rounded-full p-1.5 text-muted-foreground hover:bg-muted"><X className="h-4 w-4" /></button>
    <div className="mb-2 flex items-center gap-2 pl-8">
      <p className="text-base font-bold">צעדים ראשונים</p>
      <span className="text-sm tabular-nums text-muted-foreground">{doneCount} מתוך {steps.length}</span>
    </div>
    <div className="mb-3 h-1.5 overflow-hidden rounded-full bg-muted"><div className="h-full rounded-full transition-all" style={{ width: `${Math.max(6, (doneCount / steps.length) * 100)}%`, backgroundColor: '#16a34a' }} /></div>
    <ol className="space-y-1.5">
      {steps.map(s => <li key={s.key}>
        <button type="button" onClick={s.go} disabled={s.done} className={cn('flex w-full items-center gap-3 rounded-xl px-2 py-2 text-right transition-colors', s.done ? 'opacity-60' : 'hover:bg-muted/60', s === next && 'bg-muted/40')}>
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-muted">{s.done ? <Check className="h-5 w-5" style={{ color: '#16a34a' }} /> : s.icon}</span>
          <span className="min-w-0 flex-1"><span className={cn('block font-semibold', s.done && 'line-through')}>{s.title}</span><span className="block truncate text-xs text-muted-foreground">{s.hint}</span></span>
          {s === next && <span className="shrink-0 rounded-full px-3 py-1 text-xs font-semibold text-white" style={{ backgroundColor: '#16a34a' }}>התחלה</span>}
        </button>
      </li>)}
    </ol>
    <button type="button" onClick={askRita} className="mt-2 flex w-full items-center justify-center gap-2 rounded-xl py-2 text-sm font-semibold hover:bg-muted/60">
      <RitaAvatar className="h-6 w-6" />ריטה תעזור לך בצעד הבא
    </button>
  </section>;
}
