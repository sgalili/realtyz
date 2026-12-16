import { ArrowLeft, CalendarCheck, ListChecks, ListFilter, NotebookPen, MessagesSquare } from 'lucide-react';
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
import { Badge } from '@/components/ui/badge';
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
  Trash2,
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
  leads: 'לידים',
  demos: 'הדגמות',
  notes: 'הערות',
  calls: 'שיחות',
};

const TAB_ICON: Record<SectionTab, JSX.Element> = {
  tours: <CalendarCheck />, tasks: <ListChecks />, leads: <ListChecks />, demos: <CalendarCheck />, notes: <NotebookPen />, calls: <MessagesSquare />,
};
const TAB_TONE: Record<SectionTab, string> = {
  tours: 'text-sale', tasks: 'text-[hsl(270_70%_55%)]', leads: 'text-primary', demos: 'text-primary', notes: 'text-[#0b3982]', calls: 'text-lead-phone',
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
  leads: 'ליד חדש',
  demos: 'הדגמה חדשה',
  notes: 'הערה חדשה',
  calls: 'שיחה חדשה',
};


function IconAction({
  label,
  onClick,
  children,
  destructive,
}: {
  label: string;
  onClick: () => void;
  children: React.ReactNode;
  destructive?: boolean;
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
          className={`h-8 w-8 ${destructive ? 'text-destructive hover:bg-destructive/10 hover:text-destructive' : 'text-muted-foreground hover:text-foreground'}`}
        >
          {children}
        </Button>
      </TooltipTrigger>
      <TooltipContent>{label}</TooltipContent>
    </Tooltip>
  );
}

const TASK_FILTERS = [
  ['open', 'פתוחות'],
  ['today', 'היום'],
  ['upcoming', '7 הימים הקרובים'],
  ['overdue', 'באיחור'],
  ['missing_date', 'ללא תאריך'],
  ['completed', 'הושלמו וסגורו'],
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
    return ['open', 'today', 'upcoming', 'overdue', 'completed', 'missing_date'].includes(requested ?? '') ? requested as TaskFilter : 'open';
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
    if (requestedFilter && ['open', 'today', 'upcoming', 'overdue', 'completed', 'missing_date'].includes(requestedFilter) && requestedFilter !== taskFilter) setTaskFilter(requestedFilter);
  }, [searchParams, visibleTabs, tab, taskFilter]);

  const [editing, setEditing] = useState<CommandTask | null>(null);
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
  const renderTaskCard = (task: CommandTask) => {
    const closed = isClosedTaskStatus(task.status);
    const due = task.source === 'note' || task.source === 'imported_activity' || closed
      ? { ...dueLabel(task.dueAt), overdue: false }
      : dueLabel(task.dueAt);
    const cardKey = `${task.source}-${task.id}`;
    const isOpen = openIds.has(cardKey);
    const callSummary = isCallSummary(task);
    if (callSummary) {
      /* Call summaries: the property's photo and title (a tap opens or closes the full text), three lines when closed, then the date with edit and delete on the same row. */
      const heading = (task.title ?? '').trim() || `סיכום שיחה${task.leadName ? ` עם ${task.leadName}` : ''}`;
      return (
        <li key={cardKey} id={`task-${cardKey}`} className={`w-full scroll-mt-24 rounded-lg border-2 bg-card p-3 ${PRIORITY_BORDER[task.priority]}`}>
          <div className="flex items-start gap-2.5">
            {task.listingThumb ? <img src={task.listingThumb} alt="" loading="lazy" onError={(e) => { e.currentTarget.style.display = 'none'; }} className="h-12 w-12 shrink-0 rounded-md border object-cover" /> : null}
            <div className="min-w-0 flex-1">
              <button type="button" onClick={() => toggleCard(cardKey)} aria-expanded={isOpen} className="block w-full text-right text-[17px] font-bold leading-snug text-foreground hover:text-primary">{heading}</button>
              {task.leadName && <button type="button" disabled={!task.leadId} onClick={() => task.leadId && openLeadCard(task.leadId)} className="mt-0.5 flex items-center gap-1.5 text-[15px] font-medium text-foreground/80 hover:underline"><VoterAvatar fullName={task.leadName} profilePictureUrl={task.leadAvatar} className="h-6 w-6" />{task.leadName}</button>}
            </div>
          </div>
          {task.description && <p className={`mt-1.5 whitespace-pre-wrap break-words text-[15px] leading-relaxed text-foreground/85 ${isOpen ? '' : 'line-clamp-3'}`}>{task.description}</p>}
          <div className="mt-1 flex items-center justify-between gap-2">
            <span dir="rtl" className="text-[15px] text-muted-foreground">{due.text}</span>
            <div className="flex items-center gap-1">
              {task.source !== 'imported_activity' && <IconAction label="עריכה" onClick={() => setEditing(task)}><Pencil className="h-4 w-4" /></IconAction>}
              {task.source !== 'imported_task' && task.source !== 'imported_activity' && <IconAction label="מחיקה" destructive onClick={() => removeTask(task)}><Trash2 className="h-4 w-4" /></IconAction>}
            </div>
          </div>
        </li>
      );
    }
    return (
      <li
        key={cardKey}
        id={`task-${cardKey}`}
        className={`w-full scroll-mt-24 rounded-lg border-2 bg-card p-3 transition-colors hover:bg-accent/40 ${PRIORITY_BORDER[task.priority]}`}
      >
        <div className="min-w-0">
          <div
            role="button"
            tabIndex={0}
            onClick={() => toggleCard(cardKey)}
            onKeyDown={(event) => {
              if (event.key === 'Enter' || event.key === ' ') {
                event.preventDefault();
                toggleCard(cardKey);
              }
            }}
            aria-expanded={isOpen}
            className="flex min-w-0 cursor-pointer items-start gap-2 text-right"
          >
            {task.leadId || task.leadName || task.leadAvatar ? (
              <span className="relative shrink-0">
              <button
                type="button"
                onClick={(event) => {
                  event.stopPropagation();
                  if (task.leadId) openLeadCard(task.leadId);
                }}
                disabled={!task.leadId}
                aria-label={`פתיחת כרטיס ליד של ${task.leadName ?? 'ליד'}`}
              >
                <VoterAvatar fullName={task.leadName} profilePictureUrl={task.leadAvatar} className="h-10 w-10 shrink-0" />
              </button>
              {task.leadId && <LeadRitaModeBadge leadId={task.leadId} leadMode={task.leadRitaMode} leadAutopilot={task.leadAutopilot} />}
              </span>
            ) : null}
            <span className="min-w-0 flex-1">
              {(() => {
                const heading = (task.title ?? '').trim() || (callSummary ? `סיכום שיחה${task.leadName ? ` עם ${task.leadName}` : ''}` : 'משימה');
                const snippet = (task.description ?? '').trim().split('\n')[0] ?? '';
                return <>
                  {!task.leadName && <span className="block break-words text-[17px] font-bold leading-snug text-foreground">{heading}</span>}
                  {!task.leadName && !isOpen && snippet && snippet !== heading && <span className="mt-0.5 block line-clamp-1 break-words text-[15px] text-muted-foreground">{snippet}</span>}
                  {!task.leadName && <span dir="rtl" className={`mt-0.5 block whitespace-nowrap text-[15px] ${due.overdue ? 'font-semibold text-destructive' : due.today ? 'font-semibold text-primary' : 'text-muted-foreground'}`}>{due.overdue ? `באיחור · ${due.text}` : due.text}</span>}
                </>;
              })()}
              {task.leadName && (
                <span className="block min-w-0">
                  <span className="block min-w-0">
                    <button
                      type="button"
                      className="block max-w-full whitespace-normal break-words text-right text-[17px] font-bold leading-snug text-foreground hover:text-primary hover:underline"
                      onClick={(event) => {
                        event.stopPropagation();
                        if (task.leadId) openLeadCard(task.leadId);
                      }}
                      disabled={!task.leadId}
                    >
                      {task.leadName}
                    </button>
                    <span dir="rtl" className={`mt-0.5 block whitespace-nowrap text-[15px] ${due.overdue ? 'font-semibold text-destructive' : due.today ? 'font-semibold text-primary' : 'text-muted-foreground'}`}>
                      {due.overdue ? `באיחור · ${due.text}` : due.text}
                    </span>
                    {(() => { const heading = (task.title ?? '').trim(); const snippet = (task.description ?? '').trim().split('\n')[0] ?? ''; return <>{heading && heading !== task.leadName && <span className="mt-0.5 block break-words text-[15px] font-semibold text-foreground/90">{heading}</span>}{!isOpen && snippet && snippet !== heading && <span className="mt-0.5 block line-clamp-1 break-words text-[15px] text-muted-foreground">{snippet}</span>}</>; })()}
                    {task.relatedProperty && !task.listingId && (
                      <span className="mt-1 block break-words text-[15px] text-muted-foreground">נכס קשור: {task.relatedProperty}</span>
                    )}
                    {task.listingId && listingsEnabled && access.properties && (
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        className="mt-1 h-auto max-w-full justify-start border-0 bg-transparent p-0 text-[15px] font-medium leading-5 text-primary shadow-none hover:bg-transparent hover:underline"
                        onClick={(event) => {
                          event.stopPropagation();
                          navigate(`/properties/${task.listingId}`, { state: { returnTo: '/command-center' } });
                        }}
                      >
                        <span className="break-words text-right">{task.listingMeta ?? task.listingLabel ?? 'כרטיס נכס'}</span>
                      </Button>
                    )}
                  </span>
                </span>
              )}
            </span>
            {TASK_STATUS_LABEL[task.status] && (
              <Badge variant="outline" className="shrink-0 self-start text-[15px]" onClick={(event) => event.stopPropagation()}>{TASK_STATUS_LABEL[task.status]}</Badge>
            )}
          </div>
          {/* Action row sits at the bottom of the card so it never covers the text */}
          <div className="mt-3 flex justify-end gap-2" onClick={(event) => event.stopPropagation()}>
            <div className="flex items-center gap-2">
              {task.leadId && <IconAction label="WhatsApp" onClick={() => navigate(`/inbox?lead=${task.leadId}&channel=whatsapp`)}><BrandIcon name="whatsapp" className="h-4 w-4 text-[hsl(var(--social-whatsapp))]" /></IconAction>}
              {task.leadPhone && <Button asChild type="button" size="icon" variant="ghost" className="h-8 w-8 text-muted-foreground hover:text-foreground"><a href={`tel:${task.leadPhone}`} aria-label="שיחת טלפון" title="שיחת טלפון"><Phone className="h-4 w-4" /></a></Button>}
              {task.source !== 'imported_activity' && <IconAction label="עריכה" onClick={() => setEditing(task)}><Pencil className="h-4 w-4" /></IconAction>}
              {(task.source === 'task' || task.source === 'imported_task' || task.source === 'meeting') && !closed && (
                <IconAction label="בוצע" onClick={() => completeTask(task)}><Check className="h-4 w-4 text-success" /></IconAction>
              )}
              {task.source !== 'imported_task' && task.source !== 'imported_activity' && <IconAction label="מחיקה" destructive onClick={() => removeTask(task)}><Trash2 className="h-4 w-4" /></IconAction>}
              <IconAction label={isOpen ? 'סגירה' : 'פתיחה'} onClick={() => toggleCard(cardKey)}>
                <ChevronDown className={`h-4 w-4 transition-transform ${isOpen ? '' : 'rotate-90'}`} />
              </IconAction>
            </div>
          </div>
        </div>

        <AnimatedExpansion open={isOpen}>
          <div className="mt-3 space-y-3 border-t border-border/60 pt-3">
            {task.description && (
              <p className="w-full whitespace-pre-wrap break-words text-base leading-relaxed text-foreground/90">
                {task.description}
              </p>
            )}
          </div>
        </AnimatedExpansion>
      </li>
    );
  };

  return (
    <div dir="rtl" className="p-4 md:p-6">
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
              <ArrowLeft className="absolute left-2 top-2 !size-4 text-muted-foreground/50 transition-transform motion-safe:group-hover:-translate-x-1" aria-hidden />
            </Button>
            <button type="button" onClick={() => addNew(key)} aria-label={ADD_LABEL[key]} title={ADD_LABEL[key]} className={`absolute right-1.5 top-1.5 flex h-5 w-5 items-center justify-center rounded-full after:absolute after:-inset-2 after:content-[''] hover:opacity-80 ${TAB_TONE[key]}`}><Plus className="h-5 w-5" strokeWidth={2.5} /></button>
          </div>)}
        </div>
        <TasksHubList tasks={tasks} tabs={visibleTabs} loading={isLoading} />
        </>
      ) : <>
      {/* Page content sits exactly 20px below the hero header — no outer frame. */}
      <div className="mt-[-5px]">
        {/* Tabs first, then the "add new" button below them. Desktop keeps an
            exact 50px gap under the tabs; mobile stays as it was. */}
        <div className="mb-4 flex flex-col items-center justify-center gap-[25px] md:gap-0">
          <div dir="rtl" className="-mx-[6px] flex w-[calc(100%+12px)] max-w-none items-center gap-2 self-stretch md:mx-auto md:w-full md:max-w-2xl md:self-auto">
          {tasksHeroHost && createPortal(
            <ScheduleViewToggle view={taskView} onViewChange={setTaskView} monthCursor={taskMonth} onMonthChange={setTaskMonth} />,
            tasksHeroHost,
          )}
          </div>
          {counts[tab] === 0 && <Button size="sm" className="h-10 gap-1 bg-success text-lg font-bold text-success-foreground hover:bg-success/90 md:mt-[50px]" onClick={() => addNew(tab)}>
            <Plus className="h-4 w-4" />
            {ADD_LABEL[tab]}
          </Button>}
        </div>

        {tab === 'tasks' && taskView !== 'calendar' && (
          <div className="mb-4 flex flex-wrap justify-center gap-2" aria-label="סינון משימות">
            {TASK_FILTERS.map(([value, label]) => (
              <Button key={value} type="button" size="sm" variant={taskFilter === value ? 'default' : 'outline'} onClick={() => changeTaskFilter(value)} aria-pressed={taskFilter === value}>
                {label} ({taskFilterCounts[value]})
              </Button>
            ))}
          </div>
        )}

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
        <Button size="sm" className="h-10 gap-1 bg-success text-lg font-bold text-success-foreground hover:bg-success/90" onClick={() => addNew(tab)}>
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

