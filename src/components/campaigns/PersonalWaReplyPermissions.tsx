import { useState, type ReactNode } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useServerFn } from '@tanstack/react-start';
import { ChevronDown, Loader2, Save, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';

import { defaultPersonalWaReplySettings, personalWaReplySchema, personalWaReplySettingsChanged, type PersonalWaReplySettings } from '@/lib/personalWaReplyPolicy';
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
  const [identityExpanded, setIdentityExpanded] = useState(false);
  const [modeExpanded, setModeExpanded] = useState(false);
  const [savedSettings, setSavedSettings] = useState(initial);
  const [uniform, setUniform] = useState(() => (initial.dailyHours ?? []).every(row => row.start === initial.start && row.end === initial.end));
  const [identityChosen, setIdentityChosen] = useState(false);
  const [modeChosen, setModeChosen] = useState(false);
  const [settings, setSettings] = useState(initial);
  const [confirmed, setConfirmed] = useState(false);
  const [busy, setBusy] = useState(false);
  const save = useServerFn(savePersonalWaReplyPermissions);
  const client = useQueryClient();
  const dirty = personalWaReplySettingsChanged(savedSettings, settings);
  const update = (patch: Partial<PersonalWaReplySettings>) => { setSettings(value => ({ ...value, ...patch })); setConfirmed(false); };
  async function submit() {
    setBusy(true);
    try {
      const saved = await save({ data: { workspace, instance, settings, confirmed } });
      if (!saved) throw new Error('לא ניתן לאמת את שמירת ההגדרות');
      client.setQueryData(['personal-wa-reply-permissions', workspace, instance], saved);
      setSavedSettings(saved); setSettings(saved); setConfirmed(false);
      toast.success('הרשאות המענה נשמרו'); onClose();
    } catch (error) { toast.error(error instanceof Error ? error.message : 'שמירת ההרשאות נכשלה'); }
    finally { setBusy(false); }
  }
  return <div className="space-y-5 text-base" dir="rtl">
    <section className="space-y-3" aria-label="ימים ושעות לפעילות אוטומטית">
      <SettingsSectionToggle label="ימים ושעות לפעילות" expanded={hoursExpanded} onToggle={() => setHoursExpanded(value => !value)} />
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
    {deliverySettings}
    <section className="space-y-3"><SettingsSectionToggle label="זהות המענה" expanded={identityExpanded} onToggle={() => setIdentityExpanded(value => !value)} />{identityExpanded && <Select dir="rtl" disabled={busy} value={identityChosen ? settings.identity : '__title'} onValueChange={value => { if (value === '__title') { setIdentityChosen(false); return; } setIdentityChosen(true); update({ identity: value === 'self' ? 'self' : 'rita' }); }}><SelectTrigger aria-label="זהות המענה"><SelectValue /></SelectTrigger><SelectContent dir="rtl"><SelectItem value="__title">זהות המענה</SelectItem><SelectItem value="self">בשמי</SelectItem><SelectItem value="rita">בשם ריטה</SelectItem></SelectContent></Select>}</section>
    <section className="space-y-3"><SettingsSectionToggle label="אופן ההפעלה" expanded={modeExpanded} onToggle={() => setModeExpanded(value => !value)} />{modeExpanded && <Select dir="rtl" disabled={busy} value={modeChosen ? settings.mode : '__title'} onValueChange={value => { if (value === '__title') { setModeChosen(false); return; } if (value === 'notify' || value === 'copilot' || value === 'autopilot') { setModeChosen(true); update({ mode: value }); } }}><SelectTrigger aria-label="אופן ההפעלה"><SelectValue /></SelectTrigger><SelectContent dir="rtl"><SelectItem value="__title">אופן ההפעלה</SelectItem><SelectItem value="notify">התראה על הודעות</SelectItem><SelectItem value="copilot">חצי אוטומט עם תשובה לאישור</SelectItem><SelectItem value="autopilot">מענה אוטומטי מלא</SelectItem></SelectContent></Select>}</section>
    {settings.mode !== 'notify' && <label className="flex items-start gap-3"><Checkbox disabled={busy} checked={confirmed} onCheckedChange={value => setConfirmed(value === true)} /><span>אני מאשר את המענה במסגרת הימים, השעות וההסכמות שנקבעו לכל שיחה</span></label>}
    {!personalWaReplySchema.safeParse(settings).success && <p role="alert" className="text-destructive">יש לבחור יום פעילות ושעת סיום מאוחרת משעת ההתחלה</p>}
    {dirty && <div className="flex flex-row justify-end"><Button type="button" variant="success" className="gap-2" disabled={busy || !personalWaReplySchema.safeParse(settings).success || (settings.mode !== 'notify' && !confirmed)} onClick={() => void submit()}>{busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}שמירה</Button></div>}
  </div>;
}

function SettingsSectionToggle({ label, expanded, onToggle }: { label: string; expanded: boolean; onToggle: () => void }) {
  return <Button type="button" variant="ghost" className="wa-settings-trigger flex h-auto w-full items-center justify-between gap-3 !border-0 !bg-transparent !bg-none px-0 py-2 text-sm font-semibold !shadow-none" aria-label={label} aria-expanded={expanded} onClick={onToggle}><span className="flex items-center gap-2"><span aria-hidden className="h-2.5 w-2.5 rounded-full bg-success" />{label}</span><ChevronDown className={`h-4 w-4 transition-transform duration-200 ${expanded ? 'rotate-180' : ''}`} aria-hidden /></Button>;
}
