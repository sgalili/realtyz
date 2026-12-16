import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeft, CalendarCheck, ChevronDown, ListChecks, MessagesSquare, NotebookPen } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { useActiveWorkspaceOwnerId } from '@/hooks/useWorkspace';
import { useNavigate } from '@/lib/router-compat';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { AnimatedExpansion } from '@/components/ui/animated-expansion';
import type { CommandTask } from '@/hooks/useCommandCenter';
import { sectionOf, type SectionTab } from '@/lib/commandCenterSections';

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
};

const ROW_ICON: Partial<Record<SectionTab, JSX.Element>> = {
  tours: <CalendarCheck className="h-5 w-5 text-sale" />,
  tasks: <ListChecks className="h-5 w-5 text-[hsl(270_70%_55%)]" />,
  calls: <MessagesSquare className="h-5 w-5 text-lead-phone" />,
  notes: <NotebookPen className="h-5 w-5 text-[#0b3982]" />,
};
const ROW_KIND: Partial<Record<SectionTab, string>> = { tours: 'סיור', tasks: 'משימה', calls: 'שיחה', notes: 'הערה' };
const PAGE = 30;

function shortDate(iso: string | null) {
  if (!iso) return 'ללא תאריך';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return 'ללא תאריך';
  return d.toLocaleString('he-IL', { day: 'numeric', month: 'numeric', year: '2-digit', hour: '2-digit', minute: '2-digit' });
}

/** Tours for the home list: the latest ones, history included. */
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
        .limit(100);
      if (error) throw error;
      return data ?? [];
    },
  });
}

/** Every kind of task in one compact list, newest first; a row opens its full card on its own page. */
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
      });
    }
    const time = (row: HubRow) => (row.at ? new Date(row.at).getTime() || 0 : 0);
    return list.sort((a, b) => time(b) - time(a));
  }, [tasks, tabs, tours.data]);

  const open = (row: HubRow) => navigate(`/tasks?tab=${row.section}&focus=${encodeURIComponent(row.focus)}`);

  if (loading) return <div className="mx-auto mt-5 w-full max-w-3xl space-y-1.5">{[0, 1, 2, 3].map(i => <Skeleton key={i} className="h-11 w-full rounded-lg" />)}</div>;
  if (!rows.length) return null;

  return (
    <section dir="rtl" aria-label="כל המטלות לפי תאריך" className="mx-auto mt-5 w-full max-w-3xl">
      <ul className="divide-y overflow-hidden rounded-lg border bg-card">
        {rows.slice(0, limit).map(row => {
          const isOpen = openKey === row.key;
          return (
            <li key={row.key}>
              <div className="flex items-center gap-2.5 px-3 py-2.5">
                <span className="shrink-0" aria-label={ROW_KIND[row.section]} title={ROW_KIND[row.section]}>{ROW_ICON[row.section]}</span>
                <button type="button" onClick={() => setOpenKey(isOpen ? null : row.key)} aria-expanded={isOpen} className="flex min-w-0 flex-1 items-center gap-2 text-right">
                  <span className="min-w-0 flex-1 truncate text-[15px] font-semibold text-foreground">{row.title}</span>
                  <span className="shrink-0 text-xs tabular-nums text-muted-foreground">{shortDate(row.at)}</span>
                  <ChevronDown className={`h-4 w-4 shrink-0 text-muted-foreground transition-transform ${isOpen ? 'rotate-180' : ''}`} aria-hidden />
                </button>
                <button type="button" onClick={() => open(row)} aria-label={`מעבר לכרטיסייה: ${row.title}`} title="מעבר לכרטיסייה" className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-primary hover:bg-muted">
                  <ArrowLeft className="h-4 w-4" />
                </button>
              </div>
              <AnimatedExpansion open={isOpen}>
                <div className="space-y-1 px-3 pb-3 pe-11 ps-10 text-sm text-foreground/80">
                  <p className="text-xs font-semibold text-muted-foreground">{ROW_KIND[row.section]} · {shortDate(row.at)}</p>
                  {row.client && <p>לקוח: {row.client}</p>}
                  {row.property && <p>נכס: {row.property}</p>}
                  {row.description && <p className="whitespace-pre-line">{row.description}</p>}
                  <Button type="button" size="sm" variant="outline" onClick={() => open(row)} className="mt-1.5 h-8 gap-1">
                    מעבר לכרטיסייה <ArrowLeft className="h-4 w-4" />
                  </Button>
                </div>
              </AnimatedExpansion>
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
