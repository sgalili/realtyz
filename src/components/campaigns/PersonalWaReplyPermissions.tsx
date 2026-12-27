import { useState, type ReactNode } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useServerFn } from '@tanstack/react-start';
import { ChevronDown, Clock, Loader2, Save, UsersRound, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';

import { defaultPersonalWaReplySettings, personalWaReplySchema, type PersonalWaGroupHours, personalWaReplySettingsChanged, type PersonalWaReplySettings } from '@/lib/personalWaReplyPolicy';
import { readPersonalWaReplyPermissions, savePersonalWaReplyPermissions } from '@/lib/personalWaReplyPermissions.functions';
import { toast } from 'sonner';

export function PersonalWaReplyPermissions({ workspace, instance, user, onClose, embedded = false, deliverySettings }: { workspace: string; instance: string; user: string; onClose: () => void; embedded?: boolean; deliverySettings?: ReactNode }) {
  if (workspace !== user) return null;
  if (embedded) return <PermissionsForm key={`${user}:${workspace}:${instance}`} workspace={workspace} instance={instance} onClose={onClose} deliverySettings={deliverySettings} />;
  return <section dir="rtl" aria-label="הרשאות וכללי מענה" className="space-y-5 border-y border-border py-5">
    <div className="flex items-center justify-between gap-3"><h3 className="text-xl font-bold">הרשאות וכללי מענה</h3><Button type="button" variant="ghost" size="icon" aria-label="סגירת הרשאות וכללי מענה" title="סגירה" onClick={onClose}><X className="h-6 w-6" /></Button></div>
    <PermissionsForm key={`${user}:${workspace}:${instance}`} workspace={workspace} instance={instance} onClose={onClose} deliverySettings={deliverySettings} />
  </section>;
}

function PermissionsForm({ workspace, instance, onClose, deliverySettings }: { workspace: string; instance: string; onClose: () => void; deliverySettings?: ReactNode }) {
  const read = useServerFn(readPersonalWaReplyPermissions);
  const query = useQuery({ queryKey: ['personal-wa-reply-permissions', workspace, instance], queryFn: () => read({ data: { workspace, instance } }), staleTime: 0 });
  if (query.isPending) return <p role="status" className="flex items-center gap-2"><Loader2 className="h-4 w-4 animate-spin" />טוען הרשאות…</p>;
  if (query.isError) return <div role="alert" className="space-y-3"><p>{query.error.message}</p><Button variant="outline" onClick={() => void query.refetch()}>נסו שוב</Button></div>;
  return <PermissionsEditor workspace={workspace} instance={instance} initial={query.data ?? defaultPersonalWaReplySettings} onClose={onClose} deliverySettings={deliverySettings} />;
}

function PermissionsEditor({ workspace, instance, initial, onClose, deliverySettings }: { workspace: string; instance: string; initial: PersonalWaReplySettings; onClose: () => void; deliverySettings?: ReactNode }) {
  const [hoursExpanded, setHoursExpanded] = useState(false);
  const [savedSettings, setSavedSettings] = useState(initial);
  const [uniform, setUniform] = useState(() => (initial.dailyHours ?? []).every(row => row.start === initial.start && row.end === initial.end));
  const [settings, setSettings] = useState(initial);
  const [busy, setBusy] = useState(false);
  const save = useServerFn(savePersonalWaReplyPermissions);
  const client = useQueryClient();
  const dirty = personalWaReplySettingsChanged(savedSettings, settings);
  const update = (patch: Partial<PersonalWaReplySettings>) => { setSettings(value => ({ ...value, ...patch })); };
  async function submit() {
    setBusy(true);
    try {
      // Pressing save is the approval; how replies are handled is chosen per campaign, conversation and contact.
      const saved = await save({ data: { workspace, instance, settings, confirmed: true } });
      if (!saved) throw new Error('לא ניתן לאמת את שמירת ההגדרות');
      client.setQueryData(['personal-wa-reply-permissions', workspace, instance], saved);
      setSavedSettings(saved); setSettings(saved);
      toast.success('הרשאות המענה נשמרו'); onClose();
    } catch (error) { toast.error(error instanceof Error ? error.message : 'שמירת ההרשאות נכשלה'); }
    finally { setBusy(false); }
  }
  return <div className="space-y-5 text-base" dir="rtl">
    <section className="space-y-3" aria-label="ימים ושעות לפעילות אוטומטית">
      <SettingsSectionToggle icon={<Clock aria-hidden className="h-[18px] w-[18px] text-muted-foreground" />} label="ימים ושעות לפעילות" expanded={hoursExpanded} onToggle={() => setHoursExpanded(value => !value)} />
    {hoursExpanded && <fieldset disabled={busy} className="space-y-3">
      <div role="radiogroup" aria-label="אופן הגדרת השעות" className="grid grid-cols-2 gap-2">
        {([[true, 'שעות כלליות לכל השבוע'], [false, 'שעות לכל יום בנפרד']] as const).map(([value, label]) => <Button key={label} type="button" role="radio" aria-checked={uniform === value} variant={uniform === value ? 'success' : 'outline'} className="min-h-10 text-sm" onClick={() => { setUniform(value); if (value) update({ dailyHours: settings.days.map(day => ({ day, start: settings.start, end: settings.end })) }); }}>{label}</Button>)}
      </div>
      {uniform && <>
        <div className="flex flex-wrap gap-3">{['א׳', 'ב׳', 'ג׳', 'ד׳', 'ה׳', 'ו׳', 'ש׳'].map((day, index) => <label key={day} className="flex items-center gap-1.5"><Checkbox checked={settings.days.includes(index)} onCheckedChange={checked => { const days = checked === true ? [...new Set([...settings.days, index])].sort() : settings.days.filter(value => value !== index); update({ days, dailyHours: days.map(d => ({ day: d, start: settings.start, end: settings.end })) }); }} />{day}</label>)}</div>
        <div className="grid grid-cols-2 gap-2">
          <label className="min-w-0 space-y-1"><span className="text-sm">משעה</span><Input className="min-w-0 px-1" type="time" aria-label="כל השבוע משעה" dir="ltr" value={settings.start} onChange={event => update({ start: event.target.value, dailyHours: settings.days.map(day => ({ day, start: event.target.value, end: settings.end })) })} /></label>
          <label className="min-w-0 space-y-1"><span className="text-sm">עד שעה</span><Input className="min-w-0 px-1" type="time" aria-label="כל השבוע עד שעה" dir="ltr" value={settings.end} onChange={event => update({ end: event.target.value, dailyHours: settings.days.map(day => ({ day, start: settings.start, end: event.target.value })) })} /></label>
        </div>
      </>}
      {!uniform && ['יום ראשון', 'יום שני', 'יום שלישי', 'יום רביעי', 'יום חמישי', 'יום שישי', 'שבת'].map((day, index) => {
        const enabled = settings.days.includes(index);
        const hours = settings.dailyHours?.find(row => row.day === index) ?? { day: index, start: settings.start, end: settings.end };
        const changeDay = (checked: boolean, patch: Partial<typeof hours> = {}) => {
          const days = checked ? [...new Set([...settings.days, index])].sort() : settings.days.filter(value => value !== index);
          const dailyHours = days.map(day => day === index ? { ...hours, ...patch } : settings.dailyHours?.find(row => row.day === day) ?? { day, start: settings.start, end: settings.end });
          update({ days, dailyHours });
        };
        return <div key={day} className="grid grid-cols-[minmax(5.5rem,1fr)_minmax(0,1fr)_minmax(0,1fr)] items-center gap-2">
          <label className="flex items-center gap-2"><Checkbox checked={enabled} onCheckedChange={checked => changeDay(checked === true)} />{day}</label>
          <label className="min-w-0 space-y-1"><span className="text-sm">משעה</span><Input className="min-w-0 px-1" type="time" aria-label={`${day} משעה`} dir="ltr" value={hours.start} disabled={busy || !enabled} onChange={event => changeDay(true, { start: event.target.value })} /></label>
          <label className="min-w-0 space-y-1"><span className="text-sm">עד שעה</span><Input className="min-w-0 px-1" type="time" aria-label={`${day} עד שעה`} dir="ltr" value={hours.end} disabled={busy || !enabled} onChange={event => changeDay(true, { end: event.target.value })} /></label>
        </div>;
      })}
    </fieldset>}
    </section>
    <GroupHoursSection value={settings.groupHours ?? null} disabled={busy} onChange={groupHours => update({ groupHours })} />
    {deliverySettings}
    {!personalWaReplySchema.safeParse(settings).success && <p role="alert" className="text-destructive">יש לבחור יום פעילות ושעת סיום מאוחרת משעת ההתחלה</p>}
    {dirty && <div className="flex flex-row justify-end"><Button type="button" variant="success" className="gap-2" disabled={busy || !personalWaReplySchema.safeParse(settings).success} onClick={() => void submit()}>{busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}שמירה</Button></div>}
  </div>;
}

const DAY_SHORT = ['א׳', 'ב׳', 'ג׳', 'ד׳', 'ה׳', 'ו׳', 'ש׳'];
/** Campaign posts to WhatsApp groups: any time by default, or only on chosen days and hours. */
function GroupHoursSection({ value, disabled, onChange }: { value: PersonalWaGroupHours; disabled: boolean; onChange: (value: PersonalWaGroupHours) => void }) {
  const [expanded, setExpanded] = useState(false);
  const hours = value ?? { days: [0, 1, 2, 3, 4], start: '09:00', end: '21:00' };
  return <section className="space-y-3" aria-label="ימים ושעות לשליחה בקבוצות">
    <SettingsSectionToggle icon={<UsersRound aria-hidden className="h-[18px] w-[18px] text-muted-foreground" />} label="ימים ושעות לשליחה בקבוצות" expanded={expanded} onToggle={() => setExpanded(current => !current)} />
    {expanded && <fieldset disabled={disabled} className="space-y-3">
      <div role="radiogroup" aria-label="מתי לשלוח לקבוצות" className="grid grid-cols-2 gap-2">
        <Button type="button" role="radio" aria-checked={!value} variant={!value ? 'success' : 'outline'} className="min-h-10 text-sm" onClick={() => onChange(null)}>כל הזמן 24/7</Button>
        <Button type="button" role="radio" aria-checked={!!value} variant={value ? 'success' : 'outline'} className="min-h-10 text-sm" onClick={() => onChange(hours)}>ימים ושעות מוגדרים</Button>
      </div>
      {value && <>
        <div className="flex flex-wrap gap-3">{DAY_SHORT.map((day, index) => <label key={day} className="flex items-center gap-1.5"><Checkbox checked={value.days.includes(index)} onCheckedChange={checked => { const days = checked === true ? [...new Set([...value.days, index])].sort() : value.days.filter(d => d !== index); if (days.length) onChange({ ...value, days, dailyHours: undefined }); }} />{day}</label>)}</div>
        <div className="grid grid-cols-2 gap-2">
          <label className="min-w-0 space-y-1"><span className="text-sm">משעה</span><Input className="min-w-0 px-1" type="time" aria-label="שליחה לקבוצות משעה" dir="ltr" value={value.start} onChange={event => onChange({ ...value, start: event.target.value, dailyHours: undefined })} /></label>
          <label className="min-w-0 space-y-1"><span className="text-sm">עד שעה</span><Input className="min-w-0 px-1" type="time" aria-label="שליחה לקבוצות עד שעה" dir="ltr" value={value.end} onChange={event => onChange({ ...value, end: event.target.value, dailyHours: undefined })} /></label>
        </div>
        {value.start >= value.end && <p role="alert" className="text-sm text-destructive">שעת הסיום צריכה להיות מאוחרת משעת ההתחלה</p>}
      </>}
    </fieldset>}
  </section>;
}

function SettingsSectionToggle({ icon, label, expanded, onToggle }: { icon: ReactNode; label: string; expanded: boolean; onToggle: () => void }) {
  return <Button type="button" variant="ghost" className="wa-settings-trigger flex h-auto w-full items-center justify-between gap-3 !border-0 !bg-transparent !bg-none px-0 py-2 text-sm font-semibold !shadow-none" aria-label={label} aria-expanded={expanded} onClick={onToggle}><span className="flex items-center gap-2">{icon}{label}</span><ChevronDown className={`h-4 w-4 transition-transform duration-200 ${expanded ? 'rotate-180' : ''}`} aria-hidden /></Button>;
}
