import { useEffect, useState } from 'react';
import { dialogParts } from '@/components/ui/inline-dialog';
import { usePublicWorkspace } from '@/components/demo/PublicWorkspaceProvider';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { BellRing, CalendarDays, Footprints, MessagesSquare, Loader2, Search, ChevronDown, StickyNote, type LucideIcon } from 'lucide-react';
import { BrandIcon } from '@/components/BrandIcon';
import { cn } from '@/lib/utils';
import { TaskCalendarPanel } from '@/components/tasks/TaskCalendarPanel';

const MENU = '__menu';
import { Switch } from '@/components/ui/switch';
import { supabase } from '@/integrations/supabase/client';
import VoterAvatar from '@/components/VoterAvatar';
import { useQuery } from '@tanstack/react-query';
import { GoogleCalendarConnectCard } from '@/components/calendar/GoogleCalendarConnectCard';
import { formatPhoneDisplay } from '@/lib/formatPhone';
import { toast } from 'sonner';
import { useActiveWorkspaceOwnerId } from '@/hooks/useWorkspace';
import { TASK_WHATSAPP_RECIPIENT_OPTIONS, type TaskWhatsappRecipient } from '@/lib/taskWhatsappReminder';
import { phoneSearchDigits } from '@/lib/searchMatch';

export type TaskLeadLite = {
  profile_picture_url?: string | null;
  id: string;
  full_name: string | null;
  phone_number: string | null;
  city?: string | null;
};

export type TaskFormValues = {
  lead: TaskLeadLite | null;
  when: string;
  priority: string;
  text: string;
  actionType?: string;
  whatsappRecipient?: TaskWhatsappRecipient;
  /** Publish this time-based item to the connected Google Calendar; on by default. */
  calendarSync?: boolean;
};

/** Each type keeps the color it has on the tasks screen: tours green, tasks purple, calls blue, notes navy. */
export const TASK_TYPE_OPTIONS: ReadonlyArray<{ value: string; label: string; icon: LucideIcon; text: string; solid: string }> = [
  { value: 'meeting', label: 'סיור', icon: Footprints, text: 'text-sale', solid: 'border-sale bg-sale text-white' },
  { value: 'follow_up', label: 'משימה', icon: BellRing, text: 'text-lead-task', solid: 'border-lead-task bg-lead-task text-white' },
  { value: 'call_summary', label: 'שיחה', icon: MessagesSquare, text: 'text-lead-phone', solid: 'border-lead-phone bg-lead-phone text-white' },
  { value: 'note', label: 'הערה', icon: StickyNote, text: 'text-[#0b3982]', solid: 'border-[#0b3982] bg-[#0b3982] text-white' },
];

/** Panel title for a new item of each type ("משימה חדשה", "הערה חדשה"...). */
export const TASK_TYPE_NEW_TITLE: Record<string, string> = {
  meeting: 'סיור חדש',
  follow_up: 'משימה חדשה',
  call_summary: 'סיכום שיחה חדש',
  note: 'הערה חדשה',
};

const pad2 = (n: number) => String(n).padStart(2, '0');
const localDay = (offset: number) => { const d = new Date(); d.setDate(d.getDate() + offset); return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`; };
/** "היום" and "מחר" in words; anything further is picked as a date. */
function dayChoice(when: string): 'today' | 'tomorrow' | 'other' {
  const day = when.slice(0, 10);
  return day === localDay(0) ? 'today' : day === localDay(1) ? 'tomorrow' : 'other';
}
function otherDayLabel(when: string) {
  const d = new Date(`${when.slice(0, 10)}T12:00`);
  return Number.isNaN(d.getTime()) ? 'תאריך אחר' : new Intl.DateTimeFormat('he-IL', { weekday: 'short', day: 'numeric', month: 'numeric' }).format(d);
}

export function localDefaultDue() {
  const d = new Date(Date.now() + 60 * 60 * 1000);
  d.setSeconds(0, 0);
  return toLocalDateTime(d.toISOString());
}

export function toLocalDateTime(value: string) {
  const d = new Date(value);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/**
 * The ONE task form used both for "משימה חדשה" and for "עריכת משימה", so the
 * two dialogs are field-for-field identical: contact picker, due date with the
 * Google Calendar availability check, urgency and the task text.
 */
export default function TaskFormDialog({
  open,
  onOpenChange,
  title,
  submitLabel,
  initial,
  onSubmit,
  footerNote,
  personal = false,
  inline = false,
  lockLead = false,
  onTypeChange,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  title: string;
  submitLabel: string;
  initial?: Partial<TaskFormValues>;
  onSubmit: (values: TaskFormValues) => Promise<void>;
  footerNote?: string;
  personal?: boolean;
  /** Render inside the page instead of a popup. */
  inline?: boolean;
  /** Lead is fixed by the page; hide the separate lead picker. */
  lockLead?: boolean;
  /** Reports the chosen type while the form is shown, and null once it goes away. */
  onTypeChange?: (type: string | null) => void;
}) {
  const D = dialogParts(inline, () => onOpenChange(false));
  const demo = !!usePublicWorkspace();
  const ownerId = useActiveWorkspaceOwnerId();
  const [lead, setLead] = useState<TaskLeadLite | null>(null);
  const [leadQuery, setLeadQuery] = useState('');
  const [leadResults, setLeadResults] = useState<TaskLeadLite[]>([]);
  const [allLeadsOpen, setAllLeadsOpen] = useState(false);
  const toggleAllLeads = async () => {
    if (allLeadsOpen) { setAllLeadsOpen(false); setLeadResults([]); return; }
    if (!ownerId) return;
    setAllLeadsOpen(true); setSearching(true);
    const { data } = await (supabase as any).from('leads').select('id, full_name, phone_number, city, profile_picture_url')
      .eq('workspace_owner_id', ownerId).order('full_name', { ascending: true }).limit(500);
    setLeadResults(Array.isArray(data) ? data : []); setSearching(false);
  };
  const [searching, setSearching] = useState(false);
  const [when, setWhen] = useState(localDefaultDue());
  // A new task starts "עכשיו" (saved with the moment it is saved) until a time is picked.
  const [isNow, setIsNow] = useState(true);
  const [priority, setPriority] = useState('medium');
  const [actionType, setActionType] = useState('follow_up');
  useEffect(() => { onTypeChange?.(actionType || null); }, [actionType]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => onTypeChange?.(null), []); // eslint-disable-line react-hooks/exhaustive-deps
  const [whatsappRecipient, setWhatsappRecipient] = useState<TaskWhatsappRecipient>('none');
  const [text, setText] = useState('');
  const [calendarSync, setCalendarSync] = useState(true);
  const [saving, setSaving] = useState(false);
  const [calendarSlots, setCalendarSlots] = useState<Array<{ start: string; end: string }>>([]);
  const [calendarLoading, setCalendarLoading] = useState(false);
  const [calendarOpen, setCalendarOpen] = useState(false);
  const [calendarConnectOpen, setCalendarConnectOpen] = useState(false);
  const [calendarError, setCalendarError] = useState('');
  const calendarConnection = useQuery({
    queryKey: ['google-service-conn', 'google_calendar', ownerId],
    enabled: !!ownerId && !personal,
    queryFn: async () => {
      const { data, error } = await supabase.from('social_connections').select('id,is_connected,credentials').eq('platform', 'google_calendar').eq('workspace_owner_id', ownerId as string).order('is_connected', { ascending: false }).order('connected_at', { ascending: false }).limit(1);
      if (error) throw error;
      return (data ?? [])[0] ?? null;
    },
  });
  const calendarConnected = calendarConnection.data?.is_connected === true;

  useEffect(() => {
    if (!open) return;
    setLead(initial?.lead ?? null);
    setWhen(initial?.when || localDefaultDue());
    setIsNow(!initial?.when);
    setPriority(initial?.priority || '');
    setActionType(initial?.actionType || '');
    setWhatsappRecipient((initial?.whatsappRecipient || '') as TaskWhatsappRecipient);
    setText(initial?.text ?? '');
    setCalendarSync(initial?.calendarSync !== false);
    setLeadQuery('');
    setLeadResults([]);
    setCalendarSlots([]);
    setCalendarError('');
    setCalendarOpen(false);
    setCalendarConnectOpen(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, initial?.lead?.id, initial?.when, initial?.priority, initial?.text, initial?.actionType, initial?.whatsappRecipient, initial?.calendarSync]);

  useEffect(() => {
    if (!open || !ownerId || personal) return;
    const q = leadQuery.trim();
    if (q.length < 2) { if (!allLeadsOpen) setLeadResults([]); return; }
    setAllLeadsOpen(false);
    let cancelled = false;
    setSearching(true);
    const t = setTimeout(async () => {
      const digits = phoneSearchDigits(q);
      const filters = [`full_name.ilike.%${q}%`];
      if (digits) filters.push(`phone_number.ilike.%${digits}%`);
      const { data } = await (supabase as any)
        .from('leads')
        .select('id, full_name, phone_number, city, profile_picture_url')
        .eq('workspace_owner_id', ownerId)
        .or(filters.join(','))
        .limit(8);
      if (cancelled) return;
      setLeadResults(Array.isArray(data) ? data : []);
      setSearching(false);
    }, 250);
    return () => { cancelled = true; clearTimeout(t); setSearching(false); };
  }, [leadQuery, open, ownerId, personal]);

  const loadCalendarSlots = async () => {
    setCalendarLoading(true);
    setCalendarError('');
    try {
      const { data, error } = await supabase.functions.invoke('calendar-availability', {
        body: { lead_id: lead?.id ?? null, duration_minutes: 30, create_booking_token: false },
      });
      if (error || !data?.ok) throw new Error(data?.error || error?.message || 'calendar_unavailable');
      const slots = Array.isArray(data.slots) ? data.slots : [];
      setCalendarSlots(slots);
      if (slots[0]?.start) setWhen(toLocalDateTime(slots[0].start));
    } catch {
      setCalendarSlots([]);
      setCalendarError('לא ניתן לבדוק זמינות ביומן כרגע. אפשר לנסות שוב.');
    } finally {
      setCalendarLoading(false);
    }
  };

  const submit = async () => {
    if (!text.trim()) { toast.error('כתוב את המשימה'); return; }
    if (!when) { toast.error('בחר מועד'); return; }
    setSaving(true);
    try {
      await onSubmit({ lead, when: isNow ? toLocalDateTime(new Date().toISOString()) : when, priority: priority || 'medium', text: text.trim(), actionType: actionType || 'follow_up', whatsappRecipient: (whatsappRecipient || 'none') as TaskWhatsappRecipient, calendarSync: calendarSync && calendarConnected });
      onOpenChange(false);
    } catch (e: any) {
      toast.error(e?.message ?? 'שמירת המשימה נכשלה');
    } finally {
      setSaving(false);
    }
  };

  const leadBlock = (
          <>{!personal && !(lockLead && lead) && <div className="space-y-2">
            {lead ? (
              <div className="flex items-center justify-between gap-2 rounded-lg border border-border bg-muted/60 px-3 py-2">
                <div className="flex min-w-0 items-center gap-2">
                  <VoterAvatar
                    fullName={lead.full_name}
                    profilePictureUrl={lead.profile_picture_url}
                    className="h-9 w-9 shrink-0"
                  />
                  <div className="min-w-0">
                    <p className="truncate text-sm font-bold text-foreground">{lead.full_name || 'ללא שם'}</p>
                    <p className="truncate text-xs text-muted-foreground">
                      {lead.phone_number ? formatPhoneDisplay(lead.phone_number) : 'ללא טלפון'}
                      {lead.city ? ` · ${lead.city}` : ''}
                    </p>
                  </div>
                </div>
                <Button variant="ghost" size="sm" className="text-xs" onClick={() => { setLead(null); setLeadQuery(''); }}>
                  החלף
                </Button>
              </div>
            ) : (
              <>
                <div className="relative">
                  <Input
                    value={leadQuery}
                    onChange={(e) => setLeadQuery(e.target.value)}
                    placeholder="שיוך לאיש קשר"
                    className="pe-10"
                  />
                  {/* At the end of the field: the whole client list, to pick without typing. */}
                  <button type="button" aria-label="כל הלקוחות" title="כל הלקוחות" onClick={() => void toggleAllLeads()}
                    className="absolute end-1 top-1/2 z-10 grid h-8 w-8 -translate-y-1/2 place-items-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground">
                    <ChevronDown className={cn('h-4 w-4 transition-transform', allLeadsOpen && 'rotate-180')} />
                  </button>
                </div>
                {searching && <p className="text-xs text-muted-foreground">מחפש…</p>}
                {leadResults.length > 0 && (
                  <div className="max-h-60 space-y-1 overflow-y-auto rounded-lg border border-border p-1">
                    {leadResults.map((r) => (
                      <button
                        key={r.id}
                        type="button"
                        onClick={() => { setLead(r); setLeadResults([]); setAllLeadsOpen(false); }}
                        className="flex w-full items-center justify-between gap-2 rounded-md px-2 py-1.5 text-right transition hover:bg-accent"
                      >
                        <span className="flex min-w-0 items-center gap-2">
                          <VoterAvatar fullName={r.full_name} profilePictureUrl={r.profile_picture_url} className="h-7 w-7 shrink-0" />
                          <span className="truncate text-sm font-semibold">{r.full_name || 'ללא שם'}</span>
                        </span>
                        <span className="shrink-0 text-xs text-muted-foreground">
                          {r.phone_number ? formatPhoneDisplay(r.phone_number) : ''}
                        </span>
                      </button>
                    ))}
                  </div>
                )}
              </>
            )}
          </div>}</>
  );
  const opened = !!(actionType || text);
  const typeLabel = TASK_TYPE_OPTIONS.find(o => o.value === actionType)?.label ?? null;
  // There is no "מטלה": the button names the chosen type (סיור, משימה, שיחה, הערה).
  const shownLabel = typeLabel ? submitLabel.replace(/המטלה|מטלה|המשימה/, typeLabel) : submitLabel;
  const canSave = !!text.trim() && !!when;

  return (
    <D.Root open={open} onOpenChange={onOpenChange}>
      <D.Content dir="rtl" className="max-h-[90vh] overflow-y-auto text-right sm:max-w-md">
        <D.Header className="pe-0 text-right">
          <D.Title className="sr-only">{title}</D.Title>
          {/* First the contact it belongs to, then the four types; the rest opens once a type is picked. */}
          <div className="mb-3 empty:hidden">{leadBlock}</div>
          <div role="radiogroup" aria-label="סוג המשימה" className="grid w-full grid-cols-4 gap-2">
            {TASK_TYPE_OPTIONS.map(({ value, label, icon: Icon, text: tone, solid }) => {
              const chosen = actionType === value;
              return <button key={value} type="button" role="radio" aria-checked={chosen} title={label} onClick={() => setActionType(chosen ? '' : value)} className={cn('flex min-h-[60px] min-w-0 flex-col items-center justify-center gap-1 rounded-lg border px-1 text-xs font-semibold transition-colors', chosen ? solid : 'border-input bg-background text-foreground hover:bg-muted')}>
                <Icon className={cn('h-5 w-5', !chosen && tone)} aria-hidden="true" />
                <span className="w-full text-center leading-tight">{label}</span>
              </button>;
            })}
          </div>
        </D.Header>

        <div className="space-y-3">
          {/* The text opens only once a type is chosen; an edited item with text keeps it open. */}
          {(actionType || text) && <Textarea aria-label="משימה או תזכורת" placeholder={TASK_TYPE_OPTIONS.find(o => o.value === actionType)?.label ?? 'משימה או תזכורת'} value={text} onChange={(e) => setText(e.target.value)} rows={4} className="resize-none" />}

          {opened && <>
          {/* Day in words (today by default, or tomorrow); beyond 48 hours a date is picked. */}
          <div className={cn('grid min-w-0 gap-2', personal ? 'grid-cols-[minmax(0,1fr)_92px]' : 'grid-cols-[minmax(0,1fr)_92px_40px]')}>
            <Select value={dayChoice(when)} onValueChange={v => { if (v !== 'today') setIsNow(false); const time = when.slice(11, 16) || '09:00'; if (v === 'today') setWhen(`${localDay(0)}T${time}`); else if (v === 'tomorrow') setWhen(`${localDay(1)}T${time}`); else setWhen(`${localDay(2)}T${time}`); }}>
              <SelectTrigger aria-label="יום" className="min-w-0"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="today">היום</SelectItem>
                <SelectItem value="tomorrow">מחר</SelectItem>
                <SelectItem value="other">{dayChoice(when) === 'other' ? otherDayLabel(when) : 'תאריך אחר'}</SelectItem>
              </SelectContent>
            </Select>
            {isNow ? <button type="button" aria-label="שעה: עכשיו" onClick={() => { setWhen(toLocalDateTime(new Date().toISOString())); setIsNow(false); }} className="h-10 min-w-0 rounded-md border border-input bg-background px-2 text-center text-base">עכשיו</button>
            : <Input aria-label="שעה" dir="ltr" type="time" value={when.slice(11, 16)} onChange={(e) => e.target.value && setWhen(`${when.slice(0, 10)}T${e.target.value}`)} className="min-w-0 px-2 text-center" />}
            {!personal && <Button type="button" variant="outline" size="icon" className={cn('h-10 w-10', calendarOpen && 'bg-muted')} aria-label="לוח שנה" title="לוח שנה" aria-expanded={calendarOpen} onClick={() => setCalendarOpen(v => !v)}><CalendarDays className="h-5 w-5" /></Button>}
          </div>
          {dayChoice(when) === 'other' && <Input aria-label="תאריך" dir="ltr" type="date" min={localDay(0)} value={when.slice(0, 10)} onChange={(e) => e.target.value && setWhen(`${e.target.value}T${when.slice(11, 16) || '09:00'}`)} />}
          {!personal && calendarOpen && <TaskCalendarPanel actionType={actionType} typeLabel={TASK_TYPE_OPTIONS.find(o => o.value === actionType)?.label ?? null} when={when} onPick={(v) => { setWhen(v); setCalendarOpen(false); }} onCheckAvailability={loadCalendarSlots} checking={calendarLoading} slots={calendarSlots} />}

          {/* Calendar and WhatsApp reminder show once one of the four task types is chosen. */}
          {!personal && !!actionType && <label className="flex items-center justify-between gap-3 rounded-md border px-3 py-2">
            <span className="text-base font-semibold">פרסום ביומן גוגל</span>
            <Switch checked={calendarSync && calendarConnected} disabled={calendarConnection.isPending} onCheckedChange={checked => { setCalendarSync(checked); setCalendarConnectOpen(checked && !calendarConnected); }} aria-label="פרסום ביומן גוגל" />
          </label>}
          {!personal && calendarConnection.isSuccess && (calendarConnected || calendarConnectOpen) && <GoogleCalendarConnectCard />}
          {!personal && calendarConnection.isError && <div className="flex items-center justify-between gap-3 rounded-md border border-destructive/30 p-3 text-sm text-destructive"><span>לא ניתן לבדוק את חיבור היומן</span><Button type="button" variant="outline" size="sm" onClick={() => void calendarConnection.refetch()}>ניסיון חוזר</Button></div>}
          {calendarError && <p role="status" className="text-sm text-destructive">{calendarError}</p>}

          {!personal && !!actionType && <Select value={whatsappRecipient || MENU} onValueChange={value => setWhatsappRecipient((value === MENU ? '' : value) as TaskWhatsappRecipient)}>
            <SelectTrigger aria-label="תזכורת וואטסאפ" className="relative pr-9"><BrandIcon name="whatsapp" className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-social-whatsapp" /><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value={MENU}>תזכורת וואטסאפ</SelectItem>
              {TASK_WHATSAPP_RECIPIENT_OPTIONS.map(option => <SelectItem key={option.value} value={option.value}>{option.label}</SelectItem>)}
            </SelectContent>
          </Select>}

          </>}
          {footerNote && <p className="text-sm text-muted-foreground">{footerNote}</p>}
          {/* Faded green until the minimum is filled in; in the demo it says it cannot save there. */}
          {opened && <Button variant="success" className="w-full text-[17px] font-bold disabled:opacity-45" onClick={submit} disabled={saving || !canSave}>
            {saving && <Loader2 className="me-2 h-4 w-4 animate-spin" />}
            {shownLabel}{demo ? ' (לא אפשרי במצב הדגמה)' : ''}
          </Button>}
        </div>
      </D.Content>
    </D.Root>
  );
}
