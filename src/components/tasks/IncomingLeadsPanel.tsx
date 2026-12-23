/**
 * IncomingLeadsPanel
 * ──────────────────
 * Lives inside the Tasks page (משימות). Shows every incoming lead and every
 * scheduled demo of the ACTIVE workspace so the whole intake queue is handled
 * in one place instead of on the dashboard.
 */
import { ScheduleMonthGrid, type ScheduleView } from '@/components/dashboard/ScheduleViews';
import { formatLeadReceivedAt, intakeScheduleAt } from '@/lib/taskIntakeDates';
import { useNavigate } from '@/lib/router-compat';
import { useQuery } from '@tanstack/react-query';
import { formatDistanceToNow } from 'date-fns';
import { he } from 'date-fns/locale';
import { CalendarClock, ChevronLeft, ExternalLink } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { supabase } from '@/integrations/supabase/client';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import { useActiveWorkspaceOwnerId } from '@/hooks/useWorkspace';
import { formatPhoneDisplay } from '@/lib/formatPhone';
import VoterAvatar from '@/components/VoterAvatar';
import { ContactAvatar } from '@/components/contacts/ContactAvatar';
import { RITA_WORKSPACE_OWNER_ID } from '@/config/workspaceMode';
import { fetchAllPages } from '@/lib/fetchAllPages';

type Mode = 'leads' | 'demos';

function slotLabel(iso: string | null) {
  if (!iso) return 'מועד שיתואם';
  const d = new Date(iso);
  const day = d.toLocaleDateString('he-IL', { weekday: 'long' });
  const date = d.toLocaleDateString('he-IL', { day: '2-digit', month: '2-digit' });
  const time = d.toLocaleTimeString('he-IL', { hour: '2-digit', minute: '2-digit' });
  return `${day} ${date} · ${time}`;
}

export function useIncomingLeadsCountQuery() {
  const ownerId = useActiveWorkspaceOwnerId();
  return useQuery({
    queryKey: ['tasks-incoming-leads-count', ownerId],
    enabled: !!ownerId,
    refetchInterval: 20_000,
    queryFn: async () => {
      const since = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString();
      const { count, error } = await supabase
        .from('leads')
        .select('id', { count: 'exact', head: true })
        .eq('workspace_owner_id', ownerId!)
        .gte('created_at', since);
      if (error) throw error;
      return count ?? 0;
    },
  });
}

export function useIncomingLeadsCount() {
  return useIncomingLeadsCountQuery().data ?? 0;
}

/**
 * Demo requests arriving from the public landing page can be stored without a
 * workspace owner. Those belong to Rita's marketing workspace (the database
 * policies treat a missing owner exactly that way), so her workspace must also
 * see the rows where the owner column is still empty.
 */
function demoOwnerFilter(ownerId: string) {
  return ownerId === RITA_WORKSPACE_OWNER_ID
    ? `workspace_owner_id.eq.${ownerId},workspace_owner_id.is.null`
    : `workspace_owner_id.eq.${ownerId}`;
}

export function useScheduledDemosCountQuery() {
  const ownerId = useActiveWorkspaceOwnerId();
  return useQuery({
    queryKey: ['tasks-demos-count', ownerId],
    enabled: !!ownerId,
    refetchInterval: 20_000,
    queryFn: async () => {
      const { count, error } = await supabase
        .from('demo_requests')
        .select('id', { count: 'exact', head: true })
        .or(demoOwnerFilter(ownerId!));
      if (error) throw error;
      return count ?? 0;
    },
  });
}

export function useScheduledDemosCount() {
  return useScheduledDemosCountQuery().data ?? 0;
}

export function IncomingLeadsPanel({ mode, view, month, onMonthChange, openDay, onOpenDay }: {
  mode: Mode;
  view: ScheduleView;
  month: Date;
  onMonthChange: (month: Date) => void;
  openDay: string | null;
  onOpenDay: (day: string) => void;
}) {
  const navigate = useNavigate();
  const ownerId = useActiveWorkspaceOwnerId();

  const { data: leads, isLoading: loadingLeads } = useQuery({
    queryKey: ['tasks-incoming-leads', ownerId],
    enabled: !!ownerId && mode === 'leads',
    refetchInterval: 20_000,
    queryFn: async () => {
      const since = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString();
      return fetchAllPages<any>((from, to) => supabase
        .from('leads')
        .select('id, full_name, phone_number, city, interest_tag, lead_stage, status, created_at, received_at, received_at_has_time, profile_picture_url')
        .eq('workspace_owner_id', ownerId!)
        .gte('created_at', since)
        .order('created_at', { ascending: false })
        .range(from, to));
    },
  });

  const { data: demos, isLoading: loadingDemos } = useQuery({
    queryKey: ['tasks-scheduled-demos', ownerId],
    enabled: !!ownerId && mode === 'demos',
    refetchInterval: 20_000,
    queryFn: async () => fetchAllPages<any>((from, to) => supabase
      .from('demo_requests')
      .select('id, first_name, last_name, phone, notes, status, preferred_at, created_at, lead_id, google_event_id, google_event_link')
      .or(demoOwnerFilter(ownerId!))
      .order('preferred_at', { ascending: false, nullsFirst: false })
      .order('created_at', { ascending: false })
      .range(from, to)),
  });

  const loading = mode === 'leads' ? loadingLeads : loadingDemos;
  const rows = mode === 'leads' ? leads ?? [] : demos ?? [];

  if (loading) {
    return (
      <div className="space-y-2">
        {[0, 1, 2, 3].map((i) => (
          <Skeleton key={i} className="h-16 w-full" />
        ))}
      </div>
    );
  }

  if (rows.length === 0) {
    return (
      <p className="py-10 text-center text-sm text-muted-foreground">
        {mode === 'leads' ? 'אין פניות חדשות כרגע.' : 'אין הדגמות מתוזמנות כרגע.'}
      </p>
    );
  }

  const renderCard = (row: any) => {
        const isLead = mode === 'leads';
        const name = isLead
          ? row.full_name || 'לקוח חדש'
          : [row.first_name, row.last_name].filter(Boolean).join(' ') || 'מתווך חדש';
        const phone = isLead ? row.phone_number : row.phone;
        const target = isLead ? `/lead-crm/${row.id}` : row.lead_id ? `/lead-crm/${row.lead_id}` : '/clients/buyers';
        return (
          <li key={row.id}>
            <button
              type="button"
              onClick={() => navigate(target)}
              className="flex w-full items-start gap-3 rounded-lg border border-border bg-card p-3 text-right transition-colors hover:bg-accent/40"
            >
              {isLead ? <VoterAvatar
                fullName={name}
                profilePictureUrl={row.profile_picture_url ?? null}
                className="mt-0.5 h-9 w-9 shrink-0"
              /> : <ContactAvatar
                name={name}
                imageUrl={row.profile_picture_url ?? null}
                className="mt-0.5 h-9 w-9 shrink-0"
              />}
              {isLead ? null : <CalendarClock className="mt-1.5 h-4 w-4 shrink-0 text-primary" />}
              <span className="min-w-0 flex-1 space-y-1">
                <span className="flex flex-wrap items-center gap-2">
                  <span className="text-base font-semibold">{name}</span>
                  {isLead ? (
                    <>
                      {row.interest_tag && <Badge variant="secondary" className="text-[13px]">{row.interest_tag}</Badge>}
                      {row.city && <span className="text-[13px] text-muted-foreground">{row.city}</span>}
                    </>
                  ) : (
                    <Badge variant="secondary" className="text-[13px]">
                      {slotLabel(row.preferred_at)}
                    </Badge>
                  )}
                  {phone && (
                    <span className="text-[13px] text-muted-foreground">{formatPhoneDisplay(phone)}</span>
                  )}
                </span>
                <span className="block text-[13px] text-muted-foreground">
                  {isLead ? formatLeadReceivedAt(row.received_at, row.received_at_has_time) : row.created_at ? formatDistanceToNow(new Date(row.created_at), { addSuffix: true, locale: he }) : ''}
                  {!isLead && row.notes ? ` · ${row.notes}` : ''}
                </span>
              </span>
              <ChevronLeft className="mt-1 h-4 w-4 shrink-0 text-muted-foreground/50" />
            </button>
            {!isLead && row.google_event_link && (
              <div className="mt-1 flex justify-end">
                <Button
                  variant="ghost"
                  size="sm"
                  className="h-7 text-[13px] text-muted-foreground"
                  onClick={() => window.open(row.google_event_link, '_blank', 'width=1200,height=800,noopener,noreferrer')}
                >
                  <ExternalLink className="me-1.5 h-3.5 w-3.5" />
                  ביומן Google
                </Button>
              </div>
            )}
          </li>
        );
  };
  if (view === 'list') return <ul className="space-y-2">{rows.map(renderCard)}</ul>;
  const items = rows.map(row => ({
    id: row.id,
    at: intakeScheduleAt(mode, row),
    hasTime: mode !== 'leads' || row.received_at_has_time !== false,
    label: mode === 'leads' ? row.full_name || 'לקוח חדש' : [row.first_name, row.last_name].filter(Boolean).join(' ') || 'מתווך חדש',
    row,
  }));
  const undated = items.filter(item => !item.at);
  return <div className="space-y-4">
    <ScheduleMonthGrid items={items} monthCursor={month} onMonthChange={onMonthChange}
      openDay={openDay} onOpenDay={onOpenDay}
      renderItem={item => <ul key={item.id} className="space-y-2">{renderCard(item.row)}</ul>} />
    {undated.length > 0 && <section aria-label="ללא תאריך קבלה" className="space-y-2">
      <h3 className="text-sm font-semibold">ללא תאריך קבלה</h3>
      <ul className="space-y-2">{undated.map(item => renderCard(item.row))}</ul>
    </section>}
  </div>;
}

export default IncomingLeadsPanel;
