import { useState, type ReactNode } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Check, ChevronDown, Plus, type LucideIcon, BellRing } from 'lucide-react';
import { HandSignature } from '@/components/icons/HandSignature';
import { toast } from 'sonner';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { TASK_TYPE_OPTIONS } from '@/components/tasks/TaskFormDialog';
import { useClientSignatures, useClientTasks, type ClientTaskRow } from '@/hooks/useClientToolBadges';

const dueLabel = (iso: string | null) => {
  if (!iso) return '';
  const d = new Date(iso);
  return d.toLocaleString('he-IL', { day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit' });
};

function typeIcon(task: ClientTaskRow): LucideIcon {
  return TASK_TYPE_OPTIONS.find(o => o.value === task.metadata?.action_type)?.icon ?? BellRing;
}

function Row({ icon: Icon, title, meta, done, action }: { icon: LucideIcon; title: string; meta: string; done?: boolean; action?: ReactNode }) {
  return <li className="flex items-center gap-2.5 rounded-lg border border-border bg-background px-3 py-2">
    <Icon className={cn('h-4 w-4 shrink-0', done ? 'text-muted-foreground' : 'text-lead-task')} aria-hidden="true" />
    <div className="min-w-0 flex-1">
      <p className={cn('truncate text-sm font-semibold', done && 'text-muted-foreground line-through')}>{title}</p>
      {meta && <p className="truncate text-xs text-muted-foreground">{meta}</p>}
    </div>
    {action}
  </li>;
}

/** History below the form: collapsed to a single line so it never pushes the form away. */
function History({ count, children }: { count: number; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  if (!count) return null;
  return <div className="space-y-2">
    <button type="button" onClick={() => setOpen(v => !v)} aria-expanded={open} className="flex w-full items-center justify-between text-sm font-semibold text-muted-foreground">
      <span>היסטוריה ({count})</span>
      <ChevronDown className={cn('h-4 w-4 transition-transform', open && 'rotate-180')} />
    </button>
    {open && <ul className="space-y-1.5">{children}</ul>}
  </div>;
}

/**
 * The client's tasks inside the task panel. With open tasks: the list first and an "add" button
 * that reveals the form. With none: the form straight away. Closed tasks always sit below as history.
 */
export function ClientTaskPanelBody({ leadId, form }: { leadId: string; form: ReactNode }) {
  const queryClient = useQueryClient();
  const { data } = useClientTasks(leadId);
  const open = data?.open ?? [];
  const done = data?.done ?? [];
  const [adding, setAdding] = useState(false);
  const showForm = adding || open.length === 0;

  const complete = async (task: ClientTaskRow) => {
    const { error } = await (supabase as any).from('scheduled_items').update({ status: 'completed' }).eq('id', task.id);
    if (error) { toast.error('לא ניתן לסמן כבוצע'); return; }
    toast.success('סומן כבוצע');
    void queryClient.invalidateQueries({ queryKey: ['client-tasks', leadId] });
    void queryClient.invalidateQueries({ queryKey: ['command-center-tasks'] });
    void queryClient.invalidateQueries({ queryKey: ['smart-timeline'] });
  };

  const openList = open.length > 0 && <div className="space-y-2">
    <p className="text-sm font-bold">מטלות פתוחות ({open.length})</p>
    <ul className="space-y-1.5">
      {open.map(t => <Row key={t.id} icon={typeIcon(t)} title={t.title || t.content || 'מטלה'} meta={dueLabel(t.scheduled_for)}
        action={<Button type="button" size="icon" variant="outline" className="h-8 w-8 shrink-0 text-[#16a34a]" aria-label="סמן כבוצע" title="סמן כבוצע" onClick={() => void complete(t)}><Check className="h-4 w-4" /></Button>} />)}
    </ul>
  </div>;

  return <div className="space-y-4">
    {!showForm && openList}
    {!showForm && <Button type="button" variant="outline" className="w-full gap-2 font-bold" onClick={() => setAdding(true)}><Plus className="h-4 w-4" />הוספת מטלה חדשה</Button>}
    {showForm && form}
    {showForm && openList}
    <History count={done.length}>
      {done.map(t => <Row key={t.id} done icon={typeIcon(t)} title={t.title || t.content || 'מטלה'} meta={dueLabel(t.scheduled_for)} />)}
    </History>
  </div>;
}

const signatureStatus = (s: { status: string | null; signed_at: string | null; sent_at: string | null }) =>
  s.signed_at || s.status === 'signed' ? 'נחתם' : s.sent_at ? 'נשלח, ממתין לחתימה' : 'טיוטה';

/** Same pattern for signatures: documents still waiting first, then an add button that reveals the form. */
export function ClientSignaturePanelBody({ leadId, form }: { leadId: string; form: ReactNode }) {
  const { data } = useClientSignatures(leadId);
  const open = data?.open ?? [];
  const done = data?.done ?? [];
  const [adding, setAdding] = useState(false);
  if (adding || open.length === 0) return <>{form}</>;
  return <div className="space-y-4">
    <div className="space-y-2">
      <p className="text-sm font-bold">ממתינים לחתימה ({open.length})</p>
      <ul className="space-y-1.5">{open.map(d => <Row key={d.id} icon={HandSignature} title={d.title || 'מסמך'} meta={signatureStatus(d)} />)}</ul>
    </div>
    <Button type="button" variant="outline" className="w-full gap-2 font-bold" onClick={() => setAdding(true)}><Plus className="h-4 w-4" />מסמך חדש לחתימה</Button>
    <History count={done.length}>{done.map(d => <Row key={d.id} done icon={HandSignature} title={d.title || 'מסמך'} meta={signatureStatus(d)} />)}</History>
  </div>;
}
