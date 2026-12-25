import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeft, BellRing, CalendarCheck, ChevronDown, MessagesSquare, NotebookPen } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { useActiveWorkspaceOwnerId } from '@/hooks/useWorkspace';
import { useNavigate } from '@/lib/router-compat';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { AnimatedExpansion } from '@/components/ui/animated-expansion';
import type { CommandTask } from '@/hooks/useCommandCenter';
import { sectionOf, type SectionTab } from '@/lib/commandCenterSections';
import { isClosedTaskStatus } from '@/lib/crmImport';

/** One line on the tasks home, from any kind of task. */
type HubRow = {
  key: string;
  section: SectionTab;
  focus: string;
  title: string;
  at: string | null;
  description: string | null;
  client: string | null;
  property: string | null;
  done: boolean;
};

const ROW_ICON: Partial<Record<SectionTab, JSX.Element>> = {
  tours: <CalendarCheck className="h-5 w-5 text-sale" />,
  tasks: <BellRing className="h-5 w-5 text-[hsl(270_70%_55%)]" />,
  calls: <MessagesSquare className="h-5 w-5 text-lead-phone" />,
  notes: <NotebookPen className="h-5 w-5 text-[#0b3982]" />,
};
const ROW_KIND: Partial<Record<SectionTab, string>> = { tours: 'סיור', tasks: 'משימה', calls: 'שיחה', notes: 'הערה' };
const PAGE = 30;

const dayKey = (d: Date) => d.toLocaleDateString('en-CA', { timeZone: 'Asia/Jerusalem' });

/** The day line, like the chats: yesterday, today or tomorrow, otherwise the date. */
function dayLine(iso: string | null, now = new Date()) {
  if (!iso) return 'ללא תאריך';
  const day = new Date(iso);
  if (Number.isNaN(day.getTime())) return 'ללא תאריך';
  const key = dayKey(day);
  if (key === dayKey(now)) return 'היום';
  if (key === dayKey(new Date(now.getTime() - 86_400_000))) return 'אתמול';
  if (key === dayKey(new Date(now.getTime() + 86_400_000))) return 'מחר';
  return day.toLocaleDateString('he-IL', { timeZone: 'Asia/Jerusalem', weekday: 'long', day: 'numeric', month: 'long', year: day.getFullYear() === now.getFullYear() ? undefined : 'numeric' });
}

function timeOf(iso: string | null) {
  if (!iso) return '';
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleTimeString('he-IL', { timeZone: 'Asia/Jerusalem', hour: '2-digit', minute: '2-digit' });
}

function shortDate(iso: string | null) {
  if (!iso) return 'ללא תאריך';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return 'ללא תאריך';
  return d.toLocaleString('he-IL', { day: 'numeric', month: 'numeric', year: '2-digit', hour: '2-digit', minute: '2-digit' });
}

/** Tours for the home list: every tour, past and done included. */
function useHubTours(enabled: boolean) {
  const ownerId = useActiveWorkspaceOwnerId();
  return useQuery({
    queryKey: ['tasks-hub-tours', ownerId],
    enabled: enabled && !!ownerId,
    refetchInterval: 30_000,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('property_tours')
        .select('id, client_name, scheduled_at, property_title, property_address, notes, status')
        .eq('owner_id', ownerId!)
        .neq('status', 'cancelled')
        .order('scheduled_at', { ascending: false })
        .limit(200);
      if (error) throw error;
      return data ?? [];
    },
  });
}

/** Every kind of task in one compact list, done and past included; a row opens its full card on its own page. */
export function TasksHubList({ tasks, tabs, loading }: { tasks: CommandTask[]; tabs: SectionTab[]; loading: boolean }) {
  const navigate = useNavigate();
  const [openKey, setOpenKey] = useState<string | null>(null);
  const [limit, setLimit] = useState(PAGE);
  const tours = useHubTours(tabs.includes('tours'));

  const rows = useMemo(() => {
    const list: HubRow[] = [];
    for (const task of tasks) {
      const section = sectionOf(task);
      if (!tabs.includes(section)) continue;
      const key = `${task.source}-${task.id}`;
      list.push({
        key,
        section,
        focus: key,
        title: (task.title ?? '').trim() || ROW_KIND[section] || 'מטלה',
        at: task.dueAt,
        description: task.description,
        client: task.leadName,
        property: task.listingLabel ?? task.relatedProperty,
        done: isClosedTaskStatus(task.status),
      });
    }
    for (const tour of tours.data ?? []) {
      list.push({
        key: `tour-${tour.id}`,
        section: 'tours',
        focus: tour.id,
        title: `סיור${tour.client_name ? ` עם ${tour.client_name}` : ''}`,
        at: tour.scheduled_at,
        description: tour.notes,
        client: tour.client_name,
        property: tour.property_title || tour.property_address,
        done: tour.status === 'completed',
      });
    }
    // Everything, done and past included: today and onward first by date, then the past from the newest, then the undated.
    const todayKey = dayKey(new Date());
    const time = (row: HubRow) => (row.at ? new Date(row.at).getTime() : NaN);
    const dated = list.filter((row) => !Number.isNaN(time(row)));
    const ahead = dated.filter((row) => dayKey(new Date(row.at!)) >= todayKey).sort((a, b) => time(a) - time(b));
    const past = dated.filter((row) => dayKey(new Date(row.at!)) < todayKey).sort((a, b) => time(b) - time(a));
    return [...ahead, ...past, ...list.filter((row) => Number.isNaN(time(row)))];
  }, [tasks, tabs, tours.data]);

  const open = (row: HubRow) => navigate(`/tasks?tab=${row.section}&focus=${encodeURIComponent(row.focus)}`);

  if (loading) return <div className="mx-auto mt-5 w-full max-w-3xl space-y-1.5">{[0, 1, 2, 3].map(i => <Skeleton key={i} className="h-11 w-full rounded-lg" />)}</div>;
  if (!rows.length) return null;

  return (
    <section dir="rtl" aria-label="כל המטלות" className="-mx-2 mt-5 sm:mx-auto sm:w-full sm:max-w-3xl">
      {/* No frame around the list: the rows use the screen's whole width. */}
      <ul className="overflow-hidden bg-card">
        {rows.slice(0, limit).map((row, index, shown) => {
          const isOpen = openKey === row.key;
          const day = dayLine(row.at);
          const showDay = index === 0 || dayLine(shown[index - 1].at) !== day;
          const time = timeOf(row.at);
          return (
            <li key={row.key}>
              {showDay && <div role="separator" aria-label={day} className="flex items-center gap-3 px-3 py-2 text-xs text-muted-foreground"><span className="h-px flex-1 bg-border" /><span className="rounded-full bg-muted px-3 py-1 font-medium">{day}</span><span className="h-px flex-1 bg-border" /></div>}
              <div className="mx-0 border-b bg-card">
                <button type="button" onClick={() => setOpenKey(isOpen ? null : row.key)} aria-expanded={isOpen} className="flex w-full items-center gap-2.5 px-3 py-2.5 text-right">
                  <span className="shrink-0" aria-label={ROW_KIND[row.section]} title={ROW_KIND[row.section]}>{ROW_ICON[row.section]}</span>
                  <span className={`min-w-0 flex-1 truncate text-[15px] font-semibold ${row.done ? 'text-muted-foreground' : 'text-foreground'}`}>{row.title}</span>
                  {row.done && <span className="shrink-0 text-xs text-success">בוצעה</span>}
                  {time && <span className="shrink-0 text-xs tabular-nums text-muted-foreground">{time}</span>}
                  <ChevronDown className={`h-4 w-4 shrink-0 text-muted-foreground transition-transform ${isOpen ? 'rotate-180' : ''}`} aria-hidden />
                </button>
                <AnimatedExpansion open={isOpen}>
                  <div className="space-y-1 px-3 pb-3 ps-10 text-sm text-foreground/80">
                    <p className="text-xs font-semibold text-muted-foreground">{ROW_KIND[row.section]} · {shortDate(row.at)}</p>
                    {row.client && <p>לקוח: {row.client}</p>}
                    {row.property && <p>נכס: {row.property}</p>}
                    {row.description && <p className="whitespace-pre-line">{row.description}</p>}
                    <Button type="button" size="sm" variant="outline" onClick={() => open(row)} className="mt-1.5 h-8 gap-1">
                      מעבר לכרטיסייה <ArrowLeft className="h-4 w-4" />
                    </Button>
                  </div>
                </AnimatedExpansion>
              </div>
            </li>
          );
        })}
      </ul>
      {rows.length > limit && (
        <div className="mt-3 flex justify-center">
          <Button type="button" variant="ghost" size="sm" onClick={() => setLimit(n => n + PAGE)}>עוד מטלות ({(rows.length - limit).toLocaleString('he-IL')})</Button>
        </div>
      )}
    </section>
  );
}
