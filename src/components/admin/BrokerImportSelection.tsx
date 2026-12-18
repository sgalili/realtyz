import { useMemo, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { ChevronDown, Copy, Download, Mail, MessageCircle, Trash2, X } from 'lucide-react';
import { toast } from 'sonner';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { formatPhoneDisplay } from '@/lib/formatPhone';
import { brokerWhatsAppRequest } from '@/lib/brokerWhatsAppRequest';
import { AdminSelectionContext, type AdminSelection } from './users/adminSelection';
import { usePendingInvitations, useSentBrokers, type ContactBroker } from './BrokerContactQueueCard';

type Action = 'whatsapp' | 'email' | 'delete';
const ACTION_TEXT: Record<Action, (n: number) => string> = {
  whatsapp: n => `לשלוח הזמנה בוואטסאפ מהמספר הרשמי ל${n} חשבונות? נשלחות ברצף, ומי שכבר הוזמן או נכנס מדולג.`,
  email: n => `לשלוח הזמנה במייל ל${n} חשבונות? מי שאין לו מייל תקין או הסכמה מדולג.`,
  delete: n => `למחוק לצמיתות ${n} חשבונות עם הנכסים שייבאנו להם? אי אפשר לבטל.`,
};

/**
 * Long press on a card in the broker import lists starts multi select, the same as the users page.
 * A bottom bar shows the count, select all and the actions that fit the tab; every action ends in an inline green confirm.
 */
export function BrokerImportSelection({ tab, children }: { tab: 'pending' | 'sends' | 'imports'; children: ReactNode }) {
  const qc = useQueryClient();
  const [selecting, setSelecting] = useState(false);
  const [selected, setSelected] = useState<string[]>([]);
  const [visible, setVisible] = useState<string[]>([]);
  const [confirm, setConfirm] = useState<Action | null>(null);
  const pending = usePendingInvitations(selecting, false);
  const sends = useSentBrokers(selecting);
  const people = useMemo(() => new Map<string, ContactBroker>([...(pending.data?.brokers ?? []), ...(sends.data?.brokers ?? [])].map(b => [b.user_id, b])), [pending.data, sends.data]);
  // A new tab is a new list: the selection never carries over.
  const lastTab = useRef(tab);
  if (lastTab.current !== tab) { lastTab.current = tab; if (selecting || selected.length) { setSelecting(false); setSelected([]); setConfirm(null); } }
  const reset = () => { setSelecting(false); setSelected([]); setConfirm(null); };
  const selection: AdminSelection = {
    selecting,
    isSelected: id => selected.includes(id),
    canSelect: id => !!id,
    toggle: id => setSelected(cur => cur.includes(id) ? cur.filter(v => v !== id) : [...cur, id]),
    start: id => { setSelecting(true); setSelected(cur => cur.includes(id) ? cur : [...cur, id]); },
    reportVisible: ids => setVisible(cur => cur.join(',') === ids.join(',') ? cur : ids),
  };
  const allChosen = visible.length > 0 && visible.every(id => selected.includes(id));
  const refresh = () => ['broker-invite-queue', 'broker-contact-queue', 'broker-contact-history', 'broker-sent-brokers', 'broker-import-history'].forEach(k => void qc.invalidateQueries({ queryKey: [k] }));
  const run = useMutation({
    mutationFn: async (action: Action) => {
      const ids = selected.slice(0, 200);
      if (action === 'delete') {
        const { data, error } = await supabase.functions.invoke('super-admin-delete-users', { body: { user_ids: ids } });
        if (error) throw error;
        return { action, done: ((data as { results?: { status: string }[] })?.results ?? []).filter(r => r.status === 'deleted').length };
      }
      const data = await brokerWhatsAppRequest<{ added: number }>('admin-broker-contact', { action: 'queue_add', channel: action, broker_ids: ids });
      return { action, done: data.added ?? 0 };
    },
    onSuccess: ({ action, done }) => {
      toast.success(action === 'delete' ? `נמחקו ${done} חשבונות` : done ? `${done} נוספו לתור ויישלחו ברצף` : 'לא נמצאו חשבונות מתאימים לשליחה');
      refresh(); reset();
    },
    onError: (e: Error) => toast.error(e.message),
  });
  const phones = () => selected.map(id => people.get(id)?.phone).filter((p): p is string => !!p).map(p => formatPhoneDisplay(p));
  const copyPhones = async () => {
    const list = phones();
    if (!list.length) { toast.error('לנבחרים אין מספרי טלפון שמורים'); return; }
    await navigator.clipboard.writeText(list.join('\n'));
    toast.success(`הועתקו ${list.length} מספרים`);
  };
  const exportCsv = () => {
    const cell = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const rows = [['שם', 'טלפון', 'אימייל', 'משרד', 'רישיון', 'עיר'].map(cell).join(',')].concat(selected.map(id => {
      const b = people.get(id);
      return [b?.full_name, b?.phone ? formatPhoneDisplay(b.phone) : '', b?.email, b?.office_name, b?.license_number, b?.city].map(cell).join(',');
    }));
    const url = URL.createObjectURL(new Blob(['\ufeff' + rows.join('\n')], { type: 'text/csv;charset=utf-8' }));
    const a = document.createElement('a'); a.href = url; a.download = 'brokers.csv'; a.click(); URL.revokeObjectURL(url);
    toast.success(`יוצאו ${selected.length} חשבונות`);
  };
  const n = Math.min(selected.length, 200);
  return <AdminSelectionContext.Provider value={selection}>
    {children}
    {selecting && typeof document !== 'undefined' && createPortal(<div dir="rtl" role="toolbar" aria-label="בחירה מרובה" className="fixed inset-x-0 bottom-0 z-40 mx-auto flex max-w-xl flex-wrap items-center gap-2 rounded-t-2xl border border-b-0 bg-card p-2 pb-[calc(env(safe-area-inset-bottom)+0.5rem)] shadow-[0_-4px_16px_rgba(15,23,42,0.12)]">
      {confirm ? <>
        <p className="w-full text-sm">{ACTION_TEXT[confirm](n)}</p>
        <Button size="sm" className={confirm === 'delete' ? 'bg-destructive text-destructive-foreground hover:bg-destructive/90' : 'btn-green-3d'} disabled={run.isPending || !n} onClick={() => run.mutate(confirm)}>{confirm === 'delete' ? `מחיקת ${n}` : `אישור ושליחה ל${n}`}</Button>
        <Button size="sm" variant="outline" onClick={() => setConfirm(null)}>ביטול</Button>
      </> : <>
        <button type="button" className="inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-sm font-semibold tabular-nums hover:bg-muted disabled:opacity-60" disabled={!selected.length} aria-label={`ניקוי ${selected.length} הנבחרים`} title="ניקוי הבחירה" onClick={() => setSelected([])}>נבחרו {selected.length}{selected.length > 0 && <X className="h-3.5 w-3.5" />}</button>
        {!allChosen && visible.length > 0 && <Button variant="outline" size="sm" onClick={() => setSelected(cur => [...new Set([...cur, ...visible])])}>בחירת הכל ({visible.length})</Button>}
        <DropdownMenu dir="rtl">
          <DropdownMenuTrigger asChild><Button size="sm" className="gap-1 bg-success text-success-foreground hover:bg-success/90" disabled={!selected.length}>פעולות<ChevronDown className="h-4 w-4" /></Button></DropdownMenuTrigger>
          <DropdownMenuContent align="end" side="top" className="w-64 text-right">
            {tab !== 'sends' && <>
              <DropdownMenuItem onSelect={() => setConfirm('whatsapp')}><MessageCircle className="me-2 h-4 w-4 text-lead-whatsapp" />שליחת הזמנה בוואטסאפ ({n})</DropdownMenuItem>
              <DropdownMenuItem onSelect={() => setConfirm('email')}><Mail className="me-2 h-4 w-4" />שליחת הזמנה במייל ({n})</DropdownMenuItem>
              <DropdownMenuSeparator />
            </>}
            <DropdownMenuItem onSelect={() => void copyPhones()}><Copy className="me-2 h-4 w-4" />העתקת מספרי הטלפון</DropdownMenuItem>
            <DropdownMenuItem onSelect={exportCsv}><Download className="me-2 h-4 w-4" />ייצוא לקובץ אקסל (CSV)</DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem className="text-destructive focus:text-destructive" onSelect={() => setConfirm('delete')}><Trash2 className="me-2 h-4 w-4" />מחיקה לצמיתות ({n})</DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
        <Button variant="ghost" size="icon" className="ms-auto" aria-label="יציאה מבחירה מרובה" title="יציאה מבחירה" onClick={reset}><X className="h-4 w-4" /></Button>
      </>}
    </div>, document.body)}
  </AdminSelectionContext.Provider>;
}
