import { listingThumbOf } from '@/hooks/usePropertyNotes';
/**
 * ScheduledToursCard
 * ------------------
 * Upcoming property tours booked from public property landing pages.
 * Two views: list ("רשימה") and month calendar ("לוח שנה"), both exposing the
 * same details and the same communication actions per scheduled task.
 *
 * Outbound WhatsApp always goes through the official Meta WBA gateway
 * (see src/lib/officialWa.ts) — never a personal or Green API number.
 */
import { useEffect, useMemo, useState } from 'react';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { useLocation, useNavigate } from '@/lib/router-compat';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { supabase } from '@/integrations/supabase/client';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { CalendarClock, Check, X, Loader2, Mail, MapPin, Phone, Pencil, StickyNote } from 'lucide-react';
import { HandSignature } from '@/components/icons/HandSignature';
import { formatPhoneDisplay } from '@/lib/formatPhone';
import { LeadRitaModeBadge } from '@/components/inbox/LeadRitaModeBadge';
import { fetchAllPages } from '@/lib/fetchAllPages';
import { useActiveWorkspaceOwnerId } from '@/hooks/useWorkspace';
import VoterAvatar from '@/components/VoterAvatar';
import { BrandIcon } from '@/components/BrandIcon';
import { NewTourDialog, type EditableTour } from '@/components/dashboard/NewTourDialog';
import { SignatureStatusStrip } from '@/components/signature/SignatureStatusStrip';
import {
  ScheduleMonthGrid,
  ScheduleViewToggle,
  startOfThisMonth,
  todayKey,
  type ScheduleView,
} from '@/components/dashboard/ScheduleViews';

type Tour = {
  id: string;
  lead_id: string | null;
  ends_at: string | null;
  client_name: string;
  client_phone: string;
  client_email: string | null;
  scheduled_at: string;
  property_title: string | null;
  property_address: string | null;
  status: string;
  notes: string | null;
  whatsapp_sent_at: string | null;
  listing_id: string | null;
  metadata: Record<string, unknown> | null;
  lifecycle_stage?: string | null;
  google_event_id?: string | null;
};

const STAGE_HE: Record<string, string> = { scheduled: 'תואם', invite_sent: 'נשלחה הזמנה', agreement_sent: 'נשלח הסכם', agreement_signed: 'נחתם הסכם', completed: 'בוצע סיור', follow_up: 'נדרש פולואפ' };

const STATUS_HE: Record<string, string> = {
  pending: 'ממתין לאישור הלקוח',
  confirmed: 'מאושר',
  completed: 'בוצע',
  cancelled: 'בוטל',
};

/**
 * A tour counts as confirmed ONLY when the client explicitly accepted it.
 * Creating a tour in the app never means the client agreed, so anything that
 * is not an explicit acceptance is shown as "waiting for the client".
 */
function displayStatus(t: Tour): string {
  if (t.status !== 'confirmed') return t.status;
  const meta = (t.metadata ?? {}) as Record<string, unknown>;
  const accepted =
    meta.client_confirmed_at ??
    meta.confirmed_by_client_at ??
    meta.client_accepted_at ??
    (meta.confirmed_by === 'client' ? true : null) ??
    meta.confirmed_by_agent_at;
  return accepted ? 'confirmed' : 'pending';
}

const STATUS_CLASS: Record<string, string> = {
  pending: 'bg-amber-100 text-amber-800 border-amber-200',
  confirmed: 'bg-emerald-100 text-emerald-800 border-emerald-200',
  completed: 'bg-slate-100 text-slate-700 border-slate-200',
  cancelled: 'bg-rose-100 text-rose-800 border-rose-200',
};

const DAY_LABELS = ['א', 'ב', 'ג', 'ד', 'ה', 'ו', 'ש'];

function formatWhen(iso: string) {
  return new Date(iso).toLocaleString('he-IL', {
    timeZone: 'Asia/Jerusalem',
    weekday: 'short',
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function formatTime(iso: string) {
  return new Date(iso).toLocaleTimeString('he-IL', {
    timeZone: 'Asia/Jerusalem',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function dayKey(iso: string) {
  const d = new Date(iso);
  return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;
}

export function ScheduledToursCard({
  focusId,
  view: controlledView,
  onViewChange,
  month: controlledMonth,
  onMonthChange,
}: {
  focusId?: string | null;
  view?: ScheduleView;
  onViewChange?: (view: ScheduleView) => void;
  month?: Date;
  onMonthChange?: (month: Date) => void;
} = {}) {
  const qc = useQueryClient();
  const navigate = useNavigate();
  const location = useLocation();
  const [internalView, setInternalView] = useState<ScheduleView>('list');
  const view = controlledView ?? internalView;
  const setView = onViewChange ?? setInternalView;
  const [internalMonth, setInternalMonth] = useState(startOfThisMonth);
  const monthCursor = controlledMonth ?? internalMonth;
  const setMonthCursor = onMonthChange ?? setInternalMonth;
  const [openDay, setOpenDay] = useState<string | null>(() => todayKey());
  /** Tour whose status pill was clicked, awaiting a manual client confirmation. */
  const [confirmTarget, setConfirmTarget] = useState<Tour | null>(null);
  /** Tour being cancelled, awaiting the "notify the client?" choice. */
  const [cancelTarget, setCancelTarget] = useState<Tour | null>(null);
  const [editTarget, setEditTarget] = useState<Tour | null>(null);

  // Tours belong to ONE workspace only — never show another workspace's tours.
  const ownerId = useActiveWorkspaceOwnerId();
  const { data: tours = [], isLoading } = useQuery({
    queryKey: ['scheduled-tours', ownerId],
    enabled: !!ownerId,
    refetchInterval: 20_000,
    queryFn: async () => {
      const since = new Date(Date.now() - 2 * 60 * 60 * 1000).toISOString();
      return fetchAllPages<Tour>((from, to) => (supabase as any)
        .from('property_tours')
        .select('id, lead_id, ends_at, client_name, client_phone, client_email, scheduled_at, property_title, property_address, status, notes, whatsapp_sent_at, listing_id, metadata, lifecycle_stage, google_event_id')
        .eq('owner_id', ownerId!)
        .gte('scheduled_at', since)
        .neq('status', 'cancelled')
        .order('scheduled_at', { ascending: true })
        .range(from, to));
    },
  });

  const { data: focusedTour } = useQuery({
    queryKey: ['scheduled-tour-focus', ownerId, focusId],
    enabled: !!ownerId && !!focusId && !tours.some((t) => t.id === focusId),
    queryFn: async () => {
      const { data, error } = await (supabase as any)
        .from('property_tours')
        .select('id, lead_id, ends_at, client_name, client_phone, client_email, scheduled_at, property_title, property_address, status, notes, whatsapp_sent_at, listing_id, metadata, lifecycle_stage, google_event_id')
        .eq('owner_id', ownerId!)
        .eq('id', focusId!)
        .maybeSingle();
      if (error) throw error;
      return (data ?? null) as Tour | null;
    },
  });
  const visibleTours = focusedTour && !tours.some((t) => t.id === focusedTour.id) ? [focusedTour, ...tours] : tours;
  useEffect(() => {
    if (!focusId || !visibleTours.some((t) => t.id === focusId)) return;
    if (view !== 'list') setView('list');
    const timer = window.setTimeout(() => document.getElementById(`tour-${focusId}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 150);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focusId, visibleTours.length]);

  /** Contacts of this workspace, matched to a tour by phone number. */
  const { data: contacts } = useQuery({
    queryKey: ['tour-contact-index-mode', ownerId],
    enabled: !!ownerId,
    queryFn: async () => {
      const { data } = await supabase
        .from('leads')
        .select('id, phone_number, profile_picture_url, rita_mode, ai_autopilot')
        .eq('workspace_owner_id', ownerId!)
        .limit(2000);
      const byPhone = new Map<string, { id: string; avatar: string | null; mode: string | null; autopilot: boolean | null }>();
      const byId = new Map<string, { id: string; avatar: string | null; mode: string | null; autopilot: boolean | null }>();
      for (const row of (data ?? []) as any[]) {
        const contact = { id: String(row.id), avatar: row.profile_picture_url ?? null, mode: row.rita_mode ?? null, autopilot: row.ai_autopilot ?? null };
        const key = String(row.phone_number ?? '').replace(/\D/g, '').slice(-9);
        if (key) byPhone.set(key, contact);
        byId.set(contact.id, contact);
      }
      return { byPhone, byId };
    },
  });

  const phoneKey = (phone: string | null) => String(phone ?? '').replace(/\D/g, '').slice(-9);
  const contactOf = (t: Tour) => (t.lead_id ? contacts?.byId.get(t.lead_id) : undefined) ?? contacts?.byPhone.get(phoneKey(t.client_phone));
  const avatarOf = (t: Tour) => contactOf(t)?.avatar ?? null;
  // Only a client that still exists: a deleted client's id would open an empty card.
  const leadIdOf = (t: Tour) => contactOf(t)?.id ?? null;

  /**
   * Cover photo of every property that has a scheduled tour, so each tour row
   * shows the real thumbnail instead of an empty placeholder.
   */
  const listingIds = useMemo(
    () => Array.from(new Set(tours.map((t) => t.listing_id).filter(Boolean) as string[])),
    [tours],
  );
  /** Tours saved without a property link are matched to the property by its title or address. */
  const unlinkedNames = useMemo(
    () => Array.from(new Set(tours.filter((t) => !t.listing_id).flatMap((t) => [t.property_title, t.property_address]).map((v) => (v ?? '').trim()).filter(Boolean))),
    [tours],
  );
  const { data: listingPhotos } = useQuery({
    queryKey: ['tour-listing-photos-places', ownerId, listingIds.join(','), unlinkedNames.join('|')],
    enabled: !!ownerId && (listingIds.length > 0 || unlinkedNames.length > 0),
    queryFn: async () => {
      const cols = 'id, image_url, media_photos, neighborhood, city, property_title, address, house_number, apartment_number, latitude, longitude';
      const [byId, byName, byAddress] = await Promise.all([
        listingIds.length ? supabase.from('listings').select(cols).in('id', listingIds) : Promise.resolve({ data: [] }),
        unlinkedNames.length ? supabase.from('listings').select(cols).eq('workspace_owner_id', ownerId!).in('property_title', unlinkedNames).limit(200) : Promise.resolve({ data: [] }),
        unlinkedNames.length ? supabase.from('listings').select(cols).eq('workspace_owner_id', ownerId!).in('address', unlinkedNames).limit(200) : Promise.resolve({ data: [] }),
      ]);
      const map = new Map<string, string>();
      const places = new Map<string, string>();
      const byText = new Map<string, string>();
      const navTargets = new Map<string, { query: string; coords: boolean }>();
      for (const row of [...((byId.data ?? []) as any[]), ...((byName.data ?? []) as any[]), ...((byAddress.data ?? []) as any[])]) {
        // The property's own photos come first; image_url is often an office logo.
        const url = listingThumbOf(row);
        // Full address: street and house number, apartment, neighborhood and city.
        const txt = (v: unknown) => (typeof v === 'string' || typeof v === 'number') && String(v).trim() ? String(v).trim() : '';
        const addr = txt(row.address);
        const houseNo = txt(row.house_number);
        const streetWithNumber = houseNo && !addr.split(/[\s,]+/).includes(houseNo) ? [addr, houseNo].filter(Boolean).join(' ') : addr;
        const apartment = txt(row.apartment_number) ? `דירה ${txt(row.apartment_number)}` : '';
        const place = [streetWithNumber, apartment, txt(row.neighborhood), txt(row.city)].filter(Boolean).join(', ');
        const mapQuery = row.latitude != null && row.longitude != null ? `${row.latitude},${row.longitude}` : [streetWithNumber, txt(row.city)].filter(Boolean).join(', ');
        if (mapQuery) navTargets.set(String(row.id), { query: mapQuery, coords: row.latitude != null && row.longitude != null });
        const id = String(row.id);
        if (url) map.set(id, url);
        if (place) places.set(id, place);
        for (const text of [row.property_title, row.address]) {
          const key = typeof text === 'string' ? text.trim() : '';
          if (key && !byText.has(key)) byText.set(key, id);
        }
      }
      return Object.assign(map, { places, byText, navTargets });
    },
  });
  /** The property behind a tour: its link, or a property with the same title or address. */
  const listingOf = (t: Tour): string | null =>
    t.listing_id ?? listingPhotos?.byText.get((t.property_title ?? '').trim()) ?? listingPhotos?.byText.get((t.property_address ?? '').trim()) ?? null;



  const setStatus = useMutation({
    mutationFn: async ({ id, status }: { id: string; status: string }) => {
      const { error } = await supabase.from('property_tours').update(status === 'completed' ? { status, lifecycle_stage: 'completed' } as never : { status }).eq('id', id);
      if (error) throw error;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['scheduled-tours'] });
      qc.invalidateQueries({ queryKey: ['scheduled-tours-count'] });
    },
  });

  /** Lifecycle stage; the database trigger writes the client timeline entry. */
  const setStage = useMutation({
    mutationFn: async ({ id, stage }: { id: string; stage: string }) => {
      const { error } = await supabase.from('property_tours').update({ lifecycle_stage: stage } as never).eq('id', id);
      if (error) throw error;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['scheduled-tours'] });
      qc.invalidateQueries({ queryKey: ['smart-timeline'] });
      toast.success('שלב הסיור עודכן ונרשם בציר הזמן');
    },
    onError: () => toast.error('עדכון שלב הסיור נכשל'),
  });

  /** Marks the tour as confirmed ONLY as an explicit client acceptance. */
  const confirmByClient = useMutation({
    mutationFn: async ({ id }: { id: string }) => {
      const current = tours.find((t) => t.id === id);
      const meta = { ...(current?.metadata ?? {}), client_confirmed_at: new Date().toISOString() };
      const { error } = await supabase
        .from('property_tours')
        .update({ status: 'confirmed', metadata: meta as any })
        .eq('id', id);
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success('הסיור סומן כמאושר על ידי הלקוח');
      qc.invalidateQueries({ queryKey: ['scheduled-tours'] });
      qc.invalidateQueries({ queryKey: ['scheduled-tours-count'] });
    },
    onError: () => toast.error('עדכון האישור נכשל'),
  });

  /**
   * Cancels a tour and, when the broker chooses to, lets the client know on
   * WhatsApp through the official gateway.
   */
  const cancelTour = useMutation({
    mutationFn: async ({ tour, notify }: { tour: Tour; notify: boolean }) => {
      const { error } = await supabase
        .from('property_tours')
        .update({ status: 'cancelled' })
        .eq('id', tour.id);
      if (error) throw error;
      if (!notify || !tour.client_phone) return { notified: false };
      const where = tour.property_title || tour.property_address || 'הנכס';
      const { error: waError } = await supabase.functions.invoke('send-whatsapp', {
        body: {
          phone_number: tour.client_phone,
          message:
            `שלום ${tour.client_name || ''}, זו ריטה מהמשרד 🙂\n` +
            `הסיור ב${where} בתאריך ${formatWhen(tour.scheduled_at)} בוטל.\n` +
            `נשמח לתאם מועד חדש — אפשר להשיב כאן.`,
          ...(ownerId ? { tenant_id: ownerId } : {}),
        },
      });
      if (waError) throw waError;
      return { notified: true };
    },
    onSuccess: (res) => {
      toast.success(res?.notified ? 'הסיור בוטל והלקוח קיבל הודעה' : 'הסיור בוטל');
      setCancelTarget(null);
      qc.invalidateQueries({ queryKey: ['scheduled-tours'] });
      qc.invalidateQueries({ queryKey: ['scheduled-tours-count'] });
    },
    onError: () => toast.error('ביטול הסיור נכשל'),
  });

  const byDay = useMemo(() => {
    const map = new Map<string, Tour[]>();
    for (const t of tours) {
      const k = dayKey(t.scheduled_at);
      map.set(k, [...(map.get(k) ?? []), t]);
    }
    return map;
  }, [tours]);

  function DigiformAction({ t }: { t: Tour }) {
    const leadId = leadIdOf(t);
    const { data: formSent = false } = useQuery({
      queryKey: ['tour-digiform-sent', leadId, t.listing_id],
      enabled: !!leadId,
      queryFn: async () => {
        let query = supabase
          .from('closing_documents')
          .select('id')
          .eq('lead_id', leadId as string)
          .eq('template_key', 'tour_agreement')
          .not('sent_at', 'is', null)
          .limit(1);
        if (t.listing_id) query = query.eq('listing_id', t.listing_id);
        const { data, error } = await query;
        if (error) throw error;
        return (data?.length ?? 0) > 0;
      },
    });

    const qs = new URLSearchParams({ tour: t.id, template: 'tour_agreement' });
    if (leadId) qs.set('lead', leadId);
    if (t.listing_id) qs.set('listing', t.listing_id);
    return (
      <Button type="button" variant="ghost" size="icon" className="h-9 w-9 shrink-0 text-orange-600 hover:text-orange-700 [&_svg]:!size-5" aria-label={formSent ? 'הסכם הסיור נשלח, פתיחת החתימות' : 'הכנת הסכם סיור לחתימה'} title={formSent ? 'הסכם הסיור נשלח' : 'מסמך דיגיטלי לחתימה'}
        onClick={() => navigate(`/signatures?${qs.toString()}`, { state: { returnTo: `${location.pathname}${location.search}`, returnScroll: window.scrollY } })}>
        <HandSignature />
      </Button>
    );
  }

  function TourRow({ t }: { t: Tour }) {
    const leadId = leadIdOf(t);
    const notes = t.notes?.split('\n').filter(line => !line.trim().startsWith('הושלם')).join('\n').trim();
    return (
      <div id={`tour-${t.id}`} data-focused={focusId === t.id ? 'true' : undefined} className={`scroll-mt-24 rounded-lg border bg-muted/20 p-3 ${focusId === t.id ? 'ring-2 ring-primary' : ''}`}>
        <div className="relative flex items-center justify-between gap-2">
          <span className="absolute right-0 top-1/2 z-[1] -translate-y-1/2">
            <button type="button" onClick={() => { if (leadId) navigate(`/lead-crm/${leadId}`, { state: { returnTo: `${location.pathname}${location.search}`, returnScroll: window.scrollY } }); }} disabled={!leadId} aria-label={`תמונת ${t.client_name}`} className="block rounded-full">
              <VoterAvatar fullName={t.client_name} profilePictureUrl={avatarOf(t)} className="h-10 w-10" />
            </button>
          </span>
          <button
            type="button"
            className="flex min-w-0 flex-1 items-center gap-2 text-base font-semibold text-foreground hover:text-primary"
            onClick={() => {
              if (leadId) navigate(`/lead-crm/${leadId}`, { state: { returnTo: `${location.pathname}${location.search}`, returnScroll: window.scrollY } });
            }}
            disabled={!leadId}
            aria-label={`פתיחת כרטיס לקוח של ${t.client_name}`}
          >
            <span className="h-10 w-10 shrink-0" />
            <span className="truncate hover:underline">{t.client_name}</span>
          </button>
          <div className="flex shrink-0 items-center gap-1">
            {t.status !== 'completed' ? (
              <Button size="icon" variant="ghost" className="h-10 w-10 text-[hsl(var(--success))] [&_svg]:!size-6" onClick={() => setStatus.mutate({ id: t.id, status: 'completed' })} aria-label="סימון הסיור כבוצע" title="בוצע">
                <Check strokeWidth={2.75} />
              </Button>
            ) : null}
            <Button size="icon" variant="ghost" className="h-10 w-10 text-destructive [&_svg]:!size-6" onClick={() => setCancelTarget(t)} aria-label="ביטול הסיור" title="ביטול">
              <X strokeWidth={2.75} />
            </Button>
            {leadId && <LeadRitaModeBadge leadId={leadId} leadMode={contactOf(t)?.mode} leadAutopilot={contactOf(t)?.autopilot} />}
          </div>
        </div>
        <div className="mt-2 flex items-center gap-1">
            <Button size="icon" variant="ghost" className="h-9 w-9 text-destructive hover:text-destructive/80 [&_svg]:!size-5" asChild>
              <a href={`tel:${t.client_phone}`} aria-label="שיחת טלפון" title="שיחת טלפון">
                <Phone />
              </a>
            </Button>
              <Button
                size="icon"
                variant="ghost"
                className="h-9 w-9 text-[hsl(var(--social-whatsapp))] [&_svg]:!size-5"
                onClick={() => { if (leadId) navigate(`/inbox?lead=${leadId}&channel=whatsapp`, { state: { returnTo: `${location.pathname}${location.search}`, returnScroll: window.scrollY } }); else window.open(`https://wa.me/${(t.client_phone ?? '').replace(/\D/g, '').replace(/^0/, '972')}`, '_blank', 'noopener'); }}
                aria-label="פתיחת WhatsApp"
                title="WhatsApp"
              >
                <BrandIcon name="whatsapp" className="h-5 w-5" />
              </Button>
            <DigiformAction t={t} />
            <Button size="icon" variant="ghost" className="h-9 w-9 text-violet-600 hover:text-violet-700 [&_svg]:!size-5" onClick={() => setEditTarget(t)} aria-label="עריכת הסיור" title="עריכה">
              <Pencil />
            </Button>
          <select
            aria-label="שלב הסיור"
            value={t.lifecycle_stage ?? 'scheduled'}
            onChange={(e) => setStage.mutate({ id: t.id, stage: e.target.value })}
            className="ms-auto h-9 min-w-0 max-w-[9rem] rounded-md border border-input bg-background px-2 text-sm"
          >
            {Object.entries(STAGE_HE).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
        </div>
        {(t.property_title || t.property_address) && (() => {
          const linkedListing = listingOf(t);
          const photo = linkedListing ? listingPhotos?.get(linkedListing) : undefined;
          const title = t.property_title || t.property_address || '';
          const openProperty = () => { if (linkedListing) navigate(`/properties/${linkedListing}`, { state: { returnTo: `${location.pathname}${location.search}`, returnScroll: window.scrollY } }); };
          return (
            <button type="button" disabled={!linkedListing} onClick={openProperty} className="mt-2 flex w-full items-center gap-2 rounded-md text-start disabled:cursor-default" aria-label={`פתיחת הנכס ${title}`}>
              {photo ? <img src={photo} alt="" loading="lazy" onError={(e) => { e.currentTarget.style.display = 'none'; }} className="h-12 w-12 shrink-0 rounded-md border object-cover" /> : null}
              <span className="line-clamp-2 min-w-0 text-[15px] font-semibold leading-snug text-foreground hover:underline" title={title}>{title}</span>
            </button>
          );
        })()}
        <div className="mt-1.5 space-y-1 text-[15px] text-muted-foreground">
          {(() => {
            const id = listingOf(t);
            const place = (id && listingPhotos?.places.get(id)) || t.property_address || '';
            if (!place) return null;
            const nav = id ? listingPhotos?.navTargets.get(id) : undefined;
            const query = nav?.query ?? place;
            const waze = nav?.coords ? `https://waze.com/ul?ll=${query}&navigate=yes` : `https://waze.com/ul?q=${encodeURIComponent(query)}&navigate=yes`;
            const gmaps = `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(query)}`;
            return (
              <DropdownMenu dir="rtl">
                <DropdownMenuTrigger asChild>
                  <button type="button" className="flex max-w-full items-center gap-1.5 text-start hover:text-foreground hover:underline" aria-label={`ניווט אל ${place}`}>
                    <MapPin className="h-3.5 w-3.5 shrink-0" />
                    <span className="truncate">{place}</span>
                  </button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="start" className="min-w-48">
                  {id && <DropdownMenuItem onSelect={() => navigate(`/properties/${id}`, { state: { returnTo: `${location.pathname}${location.search}`, returnScroll: window.scrollY } })}>פתיחת הנכס</DropdownMenuItem>}
                  <DropdownMenuItem onSelect={() => window.open(waze, '_blank', 'noopener')}>ניווט בWaze</DropdownMenuItem>
                  <DropdownMenuItem onSelect={() => window.open(gmaps, '_blank', 'noopener')}>ניווט בGoogle Maps</DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            );
          })()}
          <p className="flex items-center gap-1.5">
            <CalendarClock className="h-3.5 w-3.5" />
            {formatWhen(t.scheduled_at)}
          </p>
          {t.whatsapp_sent_at ? <p className="text-emerald-600">אישור נשלח בוואטסאפ</p> : null}
          {t.client_email ? (
            <p className="flex items-center gap-1.5">
              <Mail className="h-3.5 w-3.5" />
              {t.client_email}
            </p>
          ) : null}
          {notes ? (
            <p className="flex items-start gap-1.5 text-[14px]">
              <StickyNote className="mt-0.5 h-3.5 w-3.5" />
              {notes}
            </p>
          ) : null}
        </div>
        <div className="mt-2 flex flex-wrap items-center gap-2 empty:hidden">
          {displayStatus(t) !== 'pending' && <button type="button" onClick={() => setConfirmTarget(t)} title="לחיצה לעדכון אישור הלקוח">
            <Badge variant="outline" className={`cursor-pointer text-sm transition-opacity hover:opacity-80 ${STATUS_CLASS[displayStatus(t)] ?? ''}`}>
              {STATUS_HE[displayStatus(t)] ?? t.status}
            </Badge>
          </button>}
          {t.google_event_id ? <span className="inline-flex items-center gap-1 rounded-full bg-sky-50 px-2 py-0.5 text-[13px] font-medium text-sky-700"><CalendarClock className="h-3.5 w-3.5" />ביומן Google</span> : t.metadata && typeof t.metadata === 'object' && (t.metadata as Record<string, unknown>).calendar_sync === false ? <span className="text-[13px] text-muted-foreground">לא ביומן Google</span> : null}
        </div>
        <SignatureStatusStrip leadId={leadId} listingId={t.listing_id} />
      </div>
    );
  }

  return (
    <div dir="rtl" className="space-y-3">
      <NewTourDialog
        open={!!editTarget}
        onOpenChange={(open) => { if (!open) setEditTarget(null); }}
        tour={editTarget as EditableTour | null}
      />
      {isLoading ? (
        <div className="flex justify-center py-6"><Loader2 className="h-5 w-5 animate-spin text-primary" /></div>
      ) : view === 'list' ? (
        visibleTours.length === 0 ? (
          <p className="py-4 text-center text-sm text-muted-foreground">אין סיורים מתוזמנים כרגע</p>
        ) : (
          visibleTours.map((t) => <TourRow key={t.id} t={t} />)
        )
      ) : (
        <ScheduleMonthGrid
          items={tours.map((t) => ({ id: t.id, at: t.scheduled_at, label: t.client_name, tour: t }))}
          monthCursor={monthCursor}
          onMonthChange={setMonthCursor}
          openDay={openDay}
          onOpenDay={setOpenDay}
          emptyLabel="אין סיורים ביום שנבחר"
          renderItem={(item) => <TourRow key={item.id} t={item.tour} />}
        />
      )}

      {/* Manual client confirmation, opened by clicking the status pill. */}
      <AlertDialog open={!!confirmTarget} onOpenChange={(v) => { if (!v) setConfirmTarget(null); }}>
        <AlertDialogContent dir="rtl">
          <AlertDialogHeader>
            <AlertDialogTitle>לסמן שהלקוח אישר את המועד?</AlertDialogTitle>
            <AlertDialogDescription>
              {confirmTarget
                ? `${confirmTarget.client_name} · ${formatWhen(confirmTarget.scheduled_at)}`
                : ''}
              {' '}הסטטוס יתעדכן ל"מאושר" והאירוע יישמר ביומן.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>חזרה</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                if (confirmTarget) confirmByClient.mutate({ id: confirmTarget.id });
                setConfirmTarget(null);
              }}
            >
              הלקוח אישר
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Cancellation, with an explicit "notify the client on WhatsApp?" choice. */}
      <AlertDialog open={!!cancelTarget} onOpenChange={(v) => { if (!v) setCancelTarget(null); }}>
        <AlertDialogContent dir="rtl">
          <AlertDialogHeader>
            <AlertDialogTitle>לבטל את הסיור?</AlertDialogTitle>
            <AlertDialogDescription>
              {cancelTarget ? `${cancelTarget.client_name} · ${formatWhen(cancelTarget.scheduled_at)}. ` : ''}
              רוצה שנעדכן את הלקוח בוואטסאפ על הביטול?
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter className="flex-col gap-2 sm:flex-row">
            <AlertDialogCancel disabled={cancelTour.isPending}>חזרה</AlertDialogCancel>
            <Button
              variant="outline"
              disabled={cancelTour.isPending}
              onClick={() => { if (cancelTarget) cancelTour.mutate({ tour: cancelTarget, notify: false }); }}
            >
              בטל בלי להודיע
            </Button>
            <Button
              disabled={cancelTour.isPending}
              onClick={() => { if (cancelTarget) cancelTour.mutate({ tour: cancelTarget, notify: true }); }}
            >
              {cancelTour.isPending ? <Loader2 className="me-1 h-4 w-4 animate-spin" /> : null}
              בטל והודע בוואטסאפ
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

export default ScheduledToursCard;

/**
 * Live count of upcoming tours in the ACTIVE workspace only.
 * Used by the tabs bar to show "סיורים (n)".
 */
export function useScheduledToursCountQuery() {
  const ownerId = useActiveWorkspaceOwnerId();
  return useQuery({
    queryKey: ['scheduled-tours-count', ownerId],
    enabled: !!ownerId,
    refetchInterval: 20_000,
    queryFn: async () => {
      const since = new Date(Date.now() - 2 * 60 * 60 * 1000).toISOString();
      const { count, error } = await supabase
        .from('property_tours')
        .select('id', { count: 'exact', head: true })
        .eq('owner_id', ownerId!)
        .gte('scheduled_at', since)
        .neq('status', 'cancelled');
      if (error) throw error;
      return count ?? 0;
    },
  });
}

export function useScheduledToursCount() {
  return useScheduledToursCountQuery().data ?? 0;
}
