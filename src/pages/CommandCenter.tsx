import { BellRing, CalendarCheck, ListChecks, ListFilter, NotebookPen, MessagesSquare } from 'lucide-react';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { createPortal } from 'react-dom';
import { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatedExpansion } from '@/components/ui/animated-expansion';
import { ScheduledToursCard, useScheduledToursCount } from '@/components/dashboard/ScheduledToursCard';
import { NewTourDialog } from '@/components/dashboard/NewTourDialog';
import { NewDemoDialog } from '@/components/dashboard/NewDemoDialog';
import VoterAvatar from '@/components/VoterAvatar';
import { LeadRitaModeBadge } from '@/components/inbox/LeadRitaModeBadge';
import { BrandIcon } from '@/components/BrandIcon';
import { useWorkspaceFeatures } from '@/hooks/useWorkspaceFeatures';
import { usePropertyPageAccess } from '@/hooks/usePropertyPageAccess';
import { useNavigate, useSearchParams } from '@/lib/router-compat';
import { useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { useActiveWorkspaceOwnerId } from '@/hooks/useWorkspace';
import { validateFutureCall } from '@/lib/callSchedule';
import { useUserRole } from '@/hooks/useUserRole';
import { useAppMode } from '@/hooks/useAppMode';
import { activityAudience } from '@/lib/activityAudience';
import PersonalTasks from '@/components/tasks/PersonalTasks';
import { TaskRichText, firstPhoneIn } from '@/components/tasks/TaskRichText';
import { CardNoteBlock } from '@/components/tasks/CardNoteBlock';
import { isClosedTaskStatus, taskFilterMatches, type TaskFilter } from '@/lib/crmImport';
import { DEFAULT_TABS, RITA_TABS, sectionOf, taskTabCounts, type SectionTab } from '@/lib/commandCenterSections';

import CallSummaryDialog from '@/components/tasks/CallSummaryDialog';
import { invalidateLiveData } from '@/lib/liveSync';
import {
  ScheduleMonthGrid,
  ScheduleViewToggle,
  startOfThisMonth,
  todayKey,
  type ScheduleView,
} from '@/components/dashboard/ScheduleViews';
import { Button } from '@/components/ui/button';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Skeleton } from '@/components/ui/skeleton';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import {
  ChevronDown,
  Pencil,
  Check,
  Megaphone,
  Phone,
  Plus,
  X,
  ChevronLeft,
} from 'lucide-react';
import { toast } from 'sonner';
import TaskFormDialog, { localDefaultDue, type TaskFormValues } from '@/components/tasks/TaskFormDialog';
import {
  useCommandCenterTasks,
  useCommandCenterPosts,
  TASK_STATUS_LABEL,
  POST_STATUS_LABEL,
  CHANNEL_LABEL,
  deleteCommandTask,
  deletePostActivity,
  updateCommandTask,
  type CommandTask,
} from '@/hooks/useCommandCenter';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { PropertyNotesCard } from '@/components/tasks/PropertyNotesCard';
import { SuggestedTasksCard } from '@/components/tasks/SuggestedTasksCard';
import { TasksHubList } from '@/components/tasks/TasksHubList';
import {
  IncomingLeadsPanel,
  useIncomingLeadsCount,
  useScheduledDemosCount,
} from '@/components/tasks/IncomingLeadsPanel';

/** Urgency is communicated by the card border colour instead of a label. */
const PRIORITY_BORDER: Record<CommandTask['priority'], string> = {
  high: 'border-destructive',
  medium: 'border-amber-500',
  low: 'border-border',
};

const TAB_LABEL: Record<SectionTab, string> = {
  tours: 'סיורים',
  tasks: 'משימות',
  leads: 'לקוחות',
  demos: 'הדגמות',
  notes: 'הערות',
  calls: 'שיחות',
};

const TAB_ICON: Record<SectionTab, JSX.Element> = {
  tours: <CalendarCheck />, tasks: <BellRing />, leads: <ListChecks />, demos: <CalendarCheck />, notes: <NotebookPen />, calls: <MessagesSquare />,
};
const TAB_TONE: Record<SectionTab, string> = {
  tours: 'text-sale', tasks: 'text-[hsl(270_70%_55%)]', leads: 'text-primary', demos: 'text-primary', notes: 'text-[#0b3982]', calls: 'text-lead-phone',
};

/** The "new" button of each kind wears that kind's colour, like its icon. */
const TAB_FILL: Record<SectionTab, string> = {
  tours: 'bg-sale text-sale-foreground hover:bg-sale', tasks: 'bg-[hsl(270_70%_55%)] text-white hover:bg-[hsl(270_70%_55%)]', leads: 'bg-primary text-primary-foreground hover:bg-primary', demos: 'bg-primary text-primary-foreground hover:bg-primary', notes: 'bg-[#0b3982] text-white hover:bg-[#0b3982]', calls: 'bg-lead-phone text-primary-foreground hover:bg-lead-phone',
};

/** Tabs that never show a card count next to their label. */
const TABS_WITHOUT_COUNT = new Set<SectionTab>([]);

/** A call summary card lives in the activity log with action type "interaction". */
function isCallSummary(task: CommandTask): boolean {
  return task.source === 'note' && task.actionType === 'interaction';
}

function dueLabel(dueAt: string | null) {
  if (!dueAt) return { text: 'ללא תאריך', overdue: false, today: false };
  const d = new Date(dueAt);
  const now = new Date();
  const overdue = d.getTime() < now.getTime();
  const today = d.toDateString() === now.toDateString();
  const time = d.toLocaleTimeString('he-IL', { hour: '2-digit', minute: '2-digit' });
  const date = d.toLocaleDateString('he-IL', { day: '2-digit', month: '2-digit' });
  return {
    text: today ? `היום ${time}` : `${date} ${time}`,
    overdue,
    today,
  };
}

const ADD_LABEL: Record<SectionTab, string> = {
  tours: 'סיור חדש',
  tasks: 'משימה חדשה',
  leads: 'לקוח חדש',
  demos: 'הדגמה חדשה',
  notes: 'הערה חדשה',
  calls: 'שיחה חדשה',
};


function IconAction({
  label,
  onClick,
  children,
  destructive,
  big,
}: {
  label: string;
  onClick: () => void;
  children: React.ReactNode;
  destructive?: boolean;
  big?: boolean;
}) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button
          type="button"
          size="icon"
          variant="ghost"
          aria-label={label}
          onClick={onClick}
          className={`${big ? 'h-10 w-10' : 'h-8 w-8'} ${destructive ? 'text-destructive hover:bg-destructive/10 hover:text-destructive' : 'text-muted-foreground hover:text-foreground'}`}
        >
          {children}
        </Button>
      </TooltipTrigger>
      <TooltipContent>{label}</TooltipContent>
    </Tooltip>
  );
}

type CloseReason = 'none' | 'done' | 'status' | 'irrelevant' | 'update';
const CLOSE_REASONS: [CloseReason, string][] = [
  ['none', 'בלי סיבה, למחוק עכשיו'],
  ['done', 'המשימה כבר בוצעה'],
  ['status', 'מצב הלקוח השתנה'],
  ['irrelevant', 'כבר לא רלוונטית'],
  ['update', 'קודם לעדכן משהו בכרטיס הלקוח'],
];

const TASK_FILTERS = [
  ['open', 'פתוחות'],
  ['today', 'היום'],
  ['overdue', 'באיחור'],
  ['completed', 'הושלמו'],
] as const;

export default function CommandCenter() {
  const { roles, loading } = useUserRole();
  const { isPartnerMode } = useAppMode();
  if (loading) return null;
  return activityAudience(roles, isPartnerMode) === 'professional' ? <ProfessionalCommandCenter /> : <PersonalTasks />;
}

function ProfessionalCommandCenter() {
  // Property card links only appear in workspaces that manage properties.
  const { listingsEnabled, isRitaWorkspace } = useWorkspaceFeatures();
  const access = usePropertyPageAccess();
  const visibleTabs = isRitaWorkspace ? RITA_TABS : DEFAULT_TABS;
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const qc = useQueryClient();
  const ownerId = useActiveWorkspaceOwnerId();
  const [newCallOpen, setNewCallOpen] = useState(false);
  const { data: tasks = [], isLoading } = useCommandCenterTasks();
  // Incoming leads and scheduled demos now live inside this page.
  const leadsCount = useIncomingLeadsCount();
  const demosCount = useScheduledDemosCount();
  const toursCount = useScheduledToursCount();
  
  const [tab, setTab] = useState<SectionTab>(() => {
    const requested = searchParams.get('tab') as SectionTab | null;
    return requested && visibleTabs.includes(requested) ? requested : visibleTabs[0];
  });
  /** No kind in the address: the tasks home with the four tiles. */
  const hub = !searchParams.get('tab');
  const [taskFilter, setTaskFilter] = useState<TaskFilter>(() => {
    const requested = searchParams.get('filter');
    return ['open', 'today', 'overdue', 'completed'].includes(requested ?? '') ? requested as TaskFilter : 'open';
  });
  const changeTab = (next: SectionTab) => {
    setTab(next);
    setSearchParams(current => {
      const params = new URLSearchParams(current);
      params.set('tab', next);
      if (next !== 'tasks') params.delete('filter');
      return params;
    }, { replace: true });
  };
  const changeTaskFilter = (next: TaskFilter) => {
    setTaskFilter(next);
    setSearchParams(current => {
      const params = new URLSearchParams(current);
      params.set('tab', 'tasks');
      params.set('filter', next);
      return params;
    }, { replace: true });
  };
  // Every card starts COLLAPSED when entering the page.
  const [openIds, setOpenIds] = useState<Set<string>>(new Set());

  // Switching workspaces can change the tab set — snap back to the first tab.
  useEffect(() => {
    if (!visibleTabs.includes(tab)) changeTab(visibleTabs[0]);
  }, [visibleTabs, tab]);
  useEffect(() => {
    const requestedTab = searchParams.get('tab') as SectionTab | null;
    if (requestedTab && visibleTabs.includes(requestedTab) && requestedTab !== tab) setTab(requestedTab);
    const requestedFilter = searchParams.get('filter') as TaskFilter | null;
    if (requestedFilter && ['open', 'today', 'overdue', 'completed'].includes(requestedFilter) && requestedFilter !== taskFilter) setTaskFilter(requestedFilter);
  }, [searchParams, visibleTabs, tab, taskFilter]);

  const [editing, setEditing] = useState<CommandTask | null>(null);
  // Closing a task asks why first; with no reason it is simply removed.
  const [closing, setClosing] = useState<CommandTask | null>(null);
  const [closeReason, setCloseReason] = useState<CloseReason>('none');
  useEffect(() => { if (closing) setCloseReason('none'); }, [closing]);
  const [newTourOpen, setNewTourOpen] = useState(false);
  const [newDemoOpen, setNewDemoOpen] = useState(false);
  // The same list / calendar display switch the tours tab uses.
  const [taskView, setTaskView] = useState<ScheduleView>('list');
  const [tasksHeroHost, setTasksHeroHost] = useState<HTMLElement | null>(null);
  useEffect(() => { setTasksHeroHost(document.getElementById('tasks-hero-actions')); }, []);
  const [taskMonth, setTaskMonth] = useState(startOfThisMonth);
  const [taskDay, setTaskDay] = useState<string | null>(() => todayKey());
  const toggleCard = (key: string) =>
    setOpenIds((prev) => {
      return prev.has(key) ? new Set<string>() : new Set([key]);
    });

  // A row on the tasks home opens its card here: expand it and scroll to it.
  const focusKey = searchParams.get('focus');
  useEffect(() => {
    if (!focusKey || hub || tab === 'tours' || isLoading) return;
    setOpenIds(new Set([focusKey]));
    const timer = window.setTimeout(() => document.getElementById(`task-${focusKey}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 200);
    return () => window.clearTimeout(timer);
  }, [focusKey, hub, tab, isLoading]);

  const counts = useMemo(
    () => taskTabCounts(tasks, { tours: toursCount, leads: leadsCount, demos: demosCount }),
    [tasks, leadsCount, demosCount, toursCount],
  );

  /** Opens the quick-action drawer on the right form for the active tab. */
  const addNew = (section: SectionTab) => {
    if (section === 'calls') { setNewCallOpen(true); return; }
    if (section === 'demos') {
      setNewDemoOpen(true);
      return;
    }
    if (section === 'leads') {
      navigate('/clients/buyers');
      return;
    }
    if (section === 'tours') {
      setNewTourOpen(true);
      return;
    }
    const quickTab = section === 'notes' ? 'note' : 'reminder';
    window.dispatchEvent(new CustomEvent('open-quick-actions', { detail: { tab: quickTab } }));
  };


  const taskFilterCounts = useMemo(() => {
    const source = tasks.filter(task => sectionOf(task) === 'tasks');
    return {
      open: source.filter(task => taskFilterMatches(task, 'open')).length,
      today: source.filter(task => taskFilterMatches(task, 'today')).length,
      upcoming: source.filter(task => taskFilterMatches(task, 'upcoming')).length,
      overdue: source.filter(task => taskFilterMatches(task, 'overdue')).length,
      completed: source.filter(task => taskFilterMatches(task, 'completed')).length,
      missing_date: source.filter(task => taskFilterMatches(task, 'missing_date')).length,
    } satisfies Record<TaskFilter, number>;
  }, [tasks]);
  const visible = useMemo(
    () => tasks.filter((t) => sectionOf(t) === tab && (tab !== 'tasks' || taskFilterMatches(t, taskFilter))),
    [tasks, tab, taskFilter],
  );
  useEffect(() => {
    const open = (event: Event) => { const section = (event as CustomEvent<{section: SectionTab | 'summary'}>).detail?.section; if (section === 'summary') { setTab('calls'); window.dispatchEvent(new CustomEvent('open-quick-actions', { detail: { tab: 'interaction' } })); return; } if (section && ['tasks','tours','notes','calls'].includes(section)) { setTab(section); addNew(section); } };
    window.addEventListener('tasks:quick-create', open);
    return () => window.removeEventListener('tasks:quick-create', open);
  }, []);

  const completeTask = async (task: CommandTask) => {
    if (task.source === 'imported_task') {
      const { data: current, error: readError } = await supabase.from('interaction_activity_log').select('metadata').eq('id', task.id).maybeSingle();
      if (readError) { toast.error('לא הצלחנו לקרוא את המשימה'); return; }
      const metadata = { ...((current?.metadata ?? {}) as Record<string, unknown>) };
      const data = { ...((metadata.data ?? {}) as Record<string, unknown>), 'סטטוס': 'בוצע' };
      const { error } = await supabase.from('interaction_activity_log').update({ metadata: { ...metadata, data, completed_at: new Date().toISOString() } }).eq('id', task.id).eq('workspace_owner_id', ownerId ?? '').eq('action_type', 'crm_import_task');
      if (error) { toast.error('לא הצלחנו לעדכן את המשימה'); return; }
      toast.success('המשימה סומנה כבוצעה');
      await qc.invalidateQueries({ queryKey: ['command-center-tasks'] });
      return;
    }
    if (task.source === 'meeting' && task.actionType === 'call') {
      const { error } = await supabase.from('meetings').update({ status: 'completed' }).eq('id', task.id).eq('workspace_owner_id', ownerId ?? '');
      if (error) { toast.error('לא הצלחנו לעדכן את השיחה'); return; }
      await qc.invalidateQueries({ queryKey: ['command-center-tasks'] });
      return;
    }
    if (task.source !== 'task') {
      toast.info('פגישות מתעדכנות מלוח הפגישות');
      return;
    }
    const { error } = await (supabase as any)
      .from('scheduled_items')
      .update({ status: 'completed' })
      .eq('id', task.id);
    if (error) {
      toast.error('לא הצלחנו לעדכן את המשימה');
      return;
    }
    toast.success('המשימה סומנה כבוצעה');
    qc.invalidateQueries({ queryKey: ['command-center-tasks'] });
  };

  const removeTask = async (task: CommandTask) => {
    try {
      await deleteCommandTask(task);
      toast.success('הכרטיס נמחק');
      qc.invalidateQueries({ queryKey: ['command-center-tasks'] });
    } catch (e: any) {
      toast.error(e?.message ?? 'מחיקת הכרטיס נכשלה');
    }
  };

  /** One task card — shared by the list view and the calendar day view. */
  // The client card's hero back arrow returns to this exact tab and scroll.
  const openLeadCard = (leadId: string) => navigate(`/lead-crm/${leadId}`, { state: { returnTo: window.location.pathname + window.location.search, returnScroll: window.scrollY } });
  /* The client's name always opens their card: by the linked client, else by the phone in the task (found in this workspace, or added to it). */
  const openTaskClient = async (task: CommandTask) => {
    if (task.leadId) return openLeadCard(task.leadId);
    const phone = task.leadPhone ? String(task.leadPhone) : firstPhoneIn(task.description);
    const tail = String(phone ?? '').replace(/\D/g, '').slice(-9);
    if (!ownerId || tail.length < 9) { toast.error('לא נמצא טלפון ללקוח הזה'); return; }
    const { data } = await supabase.from('leads').select('id,phone_number').eq('workspace_owner_id', ownerId).ilike('phone_number', `%${tail.slice(-7)}%`).limit(20);
    const hit = ((data ?? []) as { id: string; phone_number: string | null }[]).find(l => String(l.phone_number ?? '').replace(/\D/g, '').endsWith(tail));
    if (hit) return openLeadCard(hit.id);
    const local = `0${tail}`;
    const { data: created, error } = await supabase.from('leads').insert({ full_name: task.leadName ?? local, phone_number: local, workspace_owner_id: ownerId, status: 'new', lead_stage: 'new' } as never).select('id').single();
    if (error || !created) { toast.error('פתיחת כרטיס הלקוח נכשלה'); return; }
    openLeadCard((created as { id: string }).id);
  };
  const contactActions = (task: CommandTask) => <>
    {task.leadPhone && <Button asChild type="button" size="icon" variant="ghost" className="h-8 w-8 text-destructive hover:text-destructive/80"><a href={`tel:${task.leadPhone}`} aria-label="שיחת טלפון" title="שיחת טלפון"><Phone className="h-4 w-4" /></a></Button>}
    {task.leadId && <IconAction label="WhatsApp" onClick={() => navigate(`/inbox?lead=${task.leadId}&channel=whatsapp`)}><BrandIcon name="whatsapp" className="h-4 w-4 text-[hsl(var(--social-whatsapp))]" /></IconAction>}
    {task.source !== 'imported_activity' && <IconAction label="עריכה" onClick={() => setEditing(task)}><Pencil className="h-4 w-4" /></IconAction>}
    {task.leadId && <CardNoteBlock leadId={task.leadId} name={task.leadName} />}
  </>;
  const renderTaskCard = (task: CommandTask) => {
    const closed = isClosedTaskStatus(task.status);
    const due = task.source === 'note' || task.source === 'imported_activity' || closed
      ? { ...dueLabel(task.dueAt), overdue: false }
      : dueLabel(task.dueAt);
    const cardKey = `${task.source}-${task.id}`;
    /* The status reads as plain text inside the date line, never as a badge; an open task needs no word. */
    const statusLabel = TASK_STATUS_LABEL[task.status];
    const statusText = closed ? (statusLabel && statusLabel !== 'פתוח' ? statusLabel : 'בוצעה') : statusLabel && statusLabel !== 'פתוח' ? statusLabel : '';
    const isOpen = openIds.has(cardKey);
    const callSummary = isCallSummary(task);
    /* One compact card for every kind (calls, tasks, notes): the property's photo and the title (a tap opens or closes the full text),
       the client, three lines when closed, then the date with the actions on the same row. */
    const heading = (task.title ?? '').trim() || (callSummary ? `סיכום שיחה${task.leadName ? ` עם ${task.leadName}` : ''}` : 'משימה');
    const propertyLabel = task.listingMeta ?? task.listingLabel ?? task.relatedProperty;
    const canOpenProperty = !!task.listingId && listingsEnabled && access.properties;
    // A tap on the card goes where the task is finished: the client's card, else the property; with neither it opens the full text.
    const hasTarget = !!task.leadId || canOpenProperty;
    const openTaskTarget = () => { if (task.leadId) openLeadCard(task.leadId); else if (canOpenProperty) openProperty(); else toggleCard(cardKey); };
    const openProperty = () => { if (canOpenProperty) navigate(`/properties/${task.listingId}`, { state: { returnTo: window.location.pathname + window.location.search, returnScroll: window.scrollY } }); };
    return (
      <li key={cardKey} id={`task-${cardKey}`} onClick={(e) => { if ((e.target as HTMLElement).closest('button, a, input, [role="button"]')) return; openTaskTarget(); }} className={`w-full scroll-mt-24 cursor-pointer rounded-lg border-2 bg-card p-3 ${PRIORITY_BORDER[task.priority]}`}>
        <div className="flex items-start gap-2.5">
          {task.listingThumb ? <button type="button" onClick={openProperty} disabled={!canOpenProperty} aria-label={`פתיחת הנכס ${propertyLabel ?? ''}`} className="shrink-0 disabled:cursor-default"><img src={task.listingThumb} alt="" loading="lazy" onError={(e) => { e.currentTarget.style.display = 'none'; }} className="h-12 w-12 rounded-md border object-cover" /></button> : null}
          <div className="min-w-0 flex-1">
            <button type="button" onClick={openTaskTarget} aria-expanded={hasTarget ? undefined : isOpen} className="block w-full text-right text-[17px] font-bold leading-snug text-foreground hover:text-primary">{heading}</button>
            {task.leadName && <span className="mt-1.5 flex items-center gap-2">
              <span className="relative shrink-0">
                <button type="button" onClick={() => void openTaskClient(task)} aria-label={`פתיחת כרטיס של ${task.leadName}`}><VoterAvatar fullName={task.leadName} profilePictureUrl={task.leadAvatar} className="h-8 w-8" /></button>
              </span>
              <button type="button" onClick={() => void openTaskClient(task)} className="min-w-0 truncate text-[15px] font-medium text-primary hover:underline">{task.leadName}</button>
            </span>}
            {propertyLabel && !callSummary && (canOpenProperty
              ? <button type="button" onClick={openProperty} className="mt-0.5 block max-w-full truncate text-right text-[15px] font-medium text-primary hover:underline">{propertyLabel}</button>
              : <span className="mt-0.5 block truncate text-[15px] text-muted-foreground">{propertyLabel}</span>)}
          </div>
          {/* Done and close sit in the top left corner; in RTL the last button is furthest left. */}
          <div className="-my-1.5 -me-1.5 flex shrink-0 items-center gap-0.5 self-start">
            {task.source !== 'imported_task' && task.source !== 'imported_activity' && <IconAction big label="סגירת המשימה" destructive onClick={() => setClosing(task)}><X className="h-6 w-6" strokeWidth={2.5} /></IconAction>}
            {(task.source === 'task' || task.source === 'imported_task' || task.source === 'meeting') && !closed && (
              <IconAction big label="בוצע" onClick={() => completeTask(task)}><Check className="h-6 w-6 text-success" strokeWidth={2.5} /></IconAction>
            )}
          </div>
        </div>
        {task.description && task.description.trim() !== heading && <p className={`mt-1.5 whitespace-pre-wrap break-words text-[15px] leading-relaxed text-foreground/85 ${isOpen ? '' : 'line-clamp-3'}`}><TaskRichText text={task.description} /></p>}
        <div className="mt-1 flex items-center justify-between gap-2">
          {/* Contact and edit open the bottom row on the right, right before the status and date. */}
          <span className="flex min-w-0 items-center gap-1.5"><span className="-ms-1.5 flex shrink-0 items-center gap-0.5">{contactActions(task)}</span>
          <span dir="rtl" className={`text-[15px] ${due.overdue ? 'font-semibold text-destructive' : due.today ? 'font-semibold text-primary' : 'text-muted-foreground'}`}>{[statusText, due.overdue ? 'באיחור' : '', due.text].filter(Boolean).join(' · ')}</span></span>
          {/* Who handles the client, in the bottom left corner. */}
          {task.leadId && <LeadRitaModeBadge leadId={task.leadId} leadName={task.leadName} leadMode={task.leadRitaMode} leadAutopilot={task.leadAutopilot} className="-my-1.5 -me-1.5" />}
        </div>
      </li>
    );
  };

  return (
    <div dir="rtl" className="p-4 md:p-6">
      <Dialog open={!!closing} onOpenChange={o => { if (!o) setClosing(null); }}>
        <DialogContent dir="rtl" className="max-w-sm text-right">
          <DialogHeader className="text-right"><DialogTitle>למה נסגרת המשימה?</DialogTitle></DialogHeader>
          <div role="radiogroup" aria-label="סיבת הסגירה" className="grid gap-1.5">
            {CLOSE_REASONS.filter(([key]) => key !== 'update' || !!closing?.leadId).map(([key, label]) => <label key={key} className={`flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-2 text-sm ${closeReason === key ? 'border-primary bg-primary/5 font-semibold' : ''}`}>
              <input type="radio" name="close-reason" className="accent-primary" checked={closeReason === key} onChange={() => setCloseReason(key)} />{label}
            </label>)}
          </div>
          <DialogFooter className="gap-2 sm:justify-start">
            <Button className="bg-success text-success-foreground hover:bg-success/90" onClick={() => {
              const task = closing; if (!task) return; setClosing(null);
              if (closeReason === 'update') { if (task.leadId) openLeadCard(task.leadId); return; }
              if (closeReason === 'done' && (task.source === 'task' || task.source === 'meeting')) { void completeTask(task); return; }
              void removeTask(task);
            }}>{closeReason === 'update' ? 'לכרטיס הלקוח' : closeReason === 'done' ? 'סימון כבוצעה (1)' : 'מחיקת המשימה (1)'}</Button>
            <Button variant="ghost" onClick={() => setClosing(null)}>ביטול</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <NewTourDialog open={newTourOpen} onOpenChange={setNewTourOpen} />
      <NewDemoDialog open={newDemoOpen} onOpenChange={setNewDemoOpen} />
      <TaskFormDialog
        key={ownerId ?? 'none'}
        open={newCallOpen}
        onOpenChange={setNewCallOpen}
        title="תזמון שיחה חדשה"
        submitLabel="שמירת שיחה"
        footerNote="תזכורת WhatsApp אליך כשעה לפני השיחה. שליחה מחוץ לחלון השירות דורשת תבנית מאושרת."
        onSubmit={async (values) => {
          const validation = validateFutureCall(values.when, values.lead?.id ?? null);
          if (validation) throw new Error(validation);
          if (!ownerId) throw new Error('לא נבחר משרד');
          const { error } = await supabase.rpc('schedule_workspace_call', {
            _owner: ownerId, _lead: values.lead?.id ?? '', _starts_at: new Date(values.when).toISOString(), _notes: values.text,
          });
          if (error) throw error;
          setTaskMonth(new Date(new Date(values.when).getFullYear(), new Date(values.when).getMonth(), 1));
          const d = new Date(values.when);
          setTaskDay(`${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`);
          setTaskView('calendar');
          await qc.invalidateQueries({ queryKey: ['command-center-tasks'] });
          toast.success('השיחה נשמרה');
        }}
      />

      <header className="space-y-1">
        <h1 className="text-2xl font-bold">מטלות</h1>
        <p className="text-sm text-muted-foreground">
          כל המעקבים, ההערות, השיחות והפרסומים שממתינים לך, לפי דחיפות ותאריך יעד.
        </p>
      </header>

      {hub ? (<>
        {/* The tasks home: one tile per kind, two per row, like the campaign channel picker. A tile opens that kind's history; its + creates one. */}
        <div dir="rtl" className="mx-auto grid w-full max-w-3xl grid-cols-2 gap-3 sm:grid-cols-4">
          {visibleTabs.map(key => <div key={key} className="relative">
            <Button type="button" variant="outline" onClick={() => changeTab(key)} aria-label={`${TAB_LABEL[key]}, ${counts[key]}`}
              className="group relative h-auto min-h-36 w-full flex-col gap-3 whitespace-normal rounded-lg border-border bg-card p-4 text-center hover:border-primary hover:bg-accent focus-visible:ring-primary [&_svg]:size-7">
              <span className={TAB_TONE[key]}>{TAB_ICON[key]}</span>
              <span className="flex items-baseline justify-center gap-1.5 text-base"><span className="text-xl font-extrabold tabular-nums">{counts[key].toLocaleString('he-IL')}</span><span className="font-semibold">{TAB_LABEL[key]}</span></span>
            </Button>
            <button type="button" onClick={() => addNew(key)} aria-label={ADD_LABEL[key]} title={ADD_LABEL[key]} className={`absolute right-1.5 top-1.5 flex h-5 w-5 items-center justify-center rounded-full after:absolute after:-inset-2 after:content-[''] hover:opacity-80 ${TAB_TONE[key]}`}><Plus className="h-5 w-5" strokeWidth={2.5} /></button>
          </div>)}
        </div>
        <TasksHubList tasks={tasks} tabs={visibleTabs} loading={isLoading} />
        </>
      ) : <>
      {/* Page content sits exactly 20px below the hero header — no outer frame. */}
      {/* Task filters: the same pill tabs and spacing as the clients page. */}
      {tab === 'tasks' && taskView !== 'calendar' && (
        <div role="tablist" aria-label="סינון משימות" className="mx-auto mb-2 mt-0.5 flex w-full max-w-sm rounded-full bg-muted p-1">
          {TASK_FILTERS.map(([value, label]) => (
            <button key={value} type="button" role="tab" aria-selected={taskFilter === value} onClick={() => changeTaskFilter(value)} className={`h-9 flex-1 rounded-full text-[15px] font-bold transition ${taskFilter === value ? 'bg-background text-foreground shadow-sm' : 'text-muted-foreground'}`}>
              {taskFilterCounts[value]} {label}
            </button>
          ))}
        </div>
      )}
      <div className="mt-[-5px]">
        {/* Tabs first, then the "add new" button below them. Desktop keeps an
            exact 50px gap under the tabs; mobile stays as it was. */}
        <div className={`flex flex-col items-center justify-center gap-[25px] md:gap-0 ${counts[tab] === 0 ? 'mb-4' : ''}`}>
          <div dir="rtl" className="-mx-[6px] flex w-[calc(100%+12px)] max-w-none items-center gap-2 self-stretch md:mx-auto md:w-full md:max-w-2xl md:self-auto">
          {tasksHeroHost && createPortal(
            <ScheduleViewToggle view={taskView} onViewChange={setTaskView} monthCursor={taskMonth} onMonthChange={setTaskMonth} />,
            tasksHeroHost,
          )}
          </div>
          {counts[tab] === 0 && <Button size="sm" className={`h-10 gap-1 text-lg font-bold hover:opacity-90 md:mt-[50px] ${TAB_FILL[tab]}`} onClick={() => addNew(tab)}>
            <Plus className="h-4 w-4" />
            {ADD_LABEL[tab]}
          </Button>}
        </div>


        <SuggestedTasksCard />
        {tab === 'tours' ? (
          <ScheduledToursCard focusId={searchParams.get('focus')} view={taskView} onViewChange={setTaskView} month={taskMonth} onMonthChange={setTaskMonth} />
        ) : tab === 'leads' || tab === 'demos' ? (
          <IncomingLeadsPanel mode={tab} view={taskView} month={taskMonth} onMonthChange={setTaskMonth} openDay={taskDay} onOpenDay={setTaskDay} />

        ) : isLoading ? (
          <div className="space-y-2">
            {[0, 1, 2, 3].map((i) => (
              <Skeleton key={i} className="h-16 w-full" />
            ))}
          </div>
        ) : (
          <div className="space-y-3">
            {taskView === 'calendar' ? (
              <ScheduleMonthGrid
                items={visible.map((t) => ({
                  id: `${t.source}-${t.id}`,
                  at: t.dueAt,
                  label: t.leadName ?? t.title,
                  task: t,
                }))}
                monthCursor={taskMonth}
                onMonthChange={setTaskMonth}
                openDay={taskDay}
                onOpenDay={setTaskDay}
                headerAction={tab === 'tasks' ? <DropdownMenu dir="rtl"><DropdownMenuTrigger asChild><button type="button" aria-label="מיון וסינון משימות" title="מיון וסינון משימות" className="inline-flex h-8 w-8 items-center justify-center text-primary"><ListFilter className="h-5 w-5" /></button></DropdownMenuTrigger><DropdownMenuContent align="start" className="min-w-48">{TASK_FILTERS.map(([value, label]) => <DropdownMenuItem key={value} onSelect={() => changeTaskFilter(value)} className={taskFilter === value ? 'font-bold text-primary' : ''}>{label} ({taskFilterCounts[value]})</DropdownMenuItem>)}</DropdownMenuContent></DropdownMenu> : undefined}
                emptyLabel={tab === 'calls' ? 'אין שיחות ביום שנבחר' : tab === 'notes' ? 'אין הערות ביום שנבחר' : 'אין משימות ביום שנבחר'}
                renderItem={(item) => (
                  <ul className="space-y-2" key={item.id}>{renderTaskCard(item.task)}</ul>
                )}
              />
            ) : visible.length === 0 ? (
              <div className="flex flex-col items-center gap-3 py-10 text-center text-sm text-muted-foreground">
                <ListChecks className="h-10 w-10" aria-hidden />
                <p>אין כרטיסים בתצוגה הזו.</p>
              </div>
            ) : (
              <ul className="space-y-2">
                {visible.map((task) => renderTaskCard(task))}
              </ul>
            )}
          </div>
        )}
      </div>

      {tab === 'notes' && <PropertyNotesCard view={taskView} month={taskMonth} onMonthChange={setTaskMonth} openDay={taskDay} onOpenDay={setTaskDay} />}
      {/* Under the cards of this kind: the same green add button that an empty page shows at the top. */}
      {counts[tab] > 0 && <div className="mt-5 flex justify-center">
        <Button size="sm" className={`h-10 gap-1 text-lg font-bold hover:opacity-90 ${TAB_FILL[tab]}`} onClick={() => addNew(tab)}>
          <Plus className="h-4 w-4" />
          {ADD_LABEL[tab]}
        </Button>
      </div>}
      </>}

      {/* The edit button routes by entity type: call summaries open the call
          summary dialog, everything else opens the task form. */}
      <EditTaskDialog
        task={editing && !isCallSummary(editing) ? editing : null}
        onClose={() => setEditing(null)}
        onSaved={() => qc.invalidateQueries({ queryKey: ['command-center-tasks'] })}
      />
      <CallSummaryDialog
        logId={editing && isCallSummary(editing) ? editing.id : null}
        initialLead={
          editing?.leadId
            ? { id: editing.leadId, full_name: editing.leadName, phone_number: editing.leadPhone }
            : null
        }
        initialText={editing?.description ?? ''}
        onClose={() => setEditing(null)}
        onSaved={() => {
          qc.invalidateQueries({ queryKey: ['command-center-tasks'] });
          invalidateLiveData(qc);
        }}
      />
    </div>
  );
}

function toLocalInput(iso: string | null) {
  if (!iso) return '';
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/**
 * Editing a card reuses the EXACT same form as "משימה חדשה" — identical
 * contact picker, due date with the calendar check, urgency and task text.
 */
function EditTaskDialog({
  task,
  onClose,
  onSaved,
}: {
  task: CommandTask | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const initial = task
    ? {
        lead: task.leadId
          ? { id: task.leadId, full_name: task.leadName, phone_number: task.leadPhone }
          : null,
        when: task.dueAt ? toLocalInput(task.dueAt) : localDefaultDue(),
        priority: task.priority,
        calendarSync: task.calendarSync !== false,
        text: task.description ?? task.title ?? '',
      }
    : undefined;

  const submit = async (values: TaskFormValues) => {
    if (!task) return;
    await updateCommandTask(task, {
      title: task.source === 'note' ? undefined : values.text.slice(0, 120) || 'משימה',
      description: values.text || null,
      dueAt: task.source === 'note' ? undefined : values.when ? new Date(values.when).toISOString() : null,
      priority: values.priority,
      leadId: values.lead?.id ?? null,
      leadName: values.lead?.full_name ?? null,
      leadPhone: values.lead?.phone_number ?? null,
      calendarSync: task.source === 'task' ? values.calendarSync : undefined,
    });
    toast.success('המשימה עודכנה');
    onSaved();
    onClose();
  };

  return (
    <TaskFormDialog
      open={!!task}
      onOpenChange={(v) => { if (!v) onClose(); }}
      title="עריכת משימה"
      submitLabel="שמור משימה"
      initial={initial}
      onSubmit={submit}
    />
  );
}

