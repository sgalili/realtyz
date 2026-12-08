import { useState } from 'react';
import { Bell, UserRound, PencilLine, Bot, Plus, X, Search, RefreshCw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Checkbox } from '@/components/ui/checkbox';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from '@/components/ui/dialog';
import { monitoringKeywords, MONITORING_TREATMENTS, type MonitoringTreatment } from '@/lib/monitoringPresentation';
import { toast } from 'sonner';

export type MonitoringFormValue = { keywords: string[]; groupIds: string[]; treatment: MonitoringTreatment };
const modes = [
  { id: 'alert', icon: Bell, hint: 'לטיפול ידני' },
  { id: 'self', icon: UserRound, hint: 'תשובה ישירה שלי' },
  { id: 'copilot', icon: PencilLine, hint: 'טיוטה לאישור שלי' },
  { id: 'autopilot', icon: Bot, hint: 'מענה אוטומטי של ריטה' },
] as const;

export function MonitoringRuleForm({ initial, groups, loading = false, error = false, onRefresh, onSave, onCancel }: {
  initial?: MonitoringFormValue; groups: Array<{ id: string; name: string }>; loading?: boolean; error?: boolean;
  onRefresh: () => void; onSave: (value: MonitoringFormValue) => Promise<void>; onCancel: () => void;
}) {
  const [keywords, setKeywords] = useState(initial?.keywords ?? []);
  const [input, setInput] = useState('');
  const [groupIds, setGroupIds] = useState(initial?.groupIds ?? []);
  const [manualGroups, setManualGroups] = useState(!!initial?.groupIds.length);
  const [filter, setFilter] = useState('');
  const [treatment, setTreatment] = useState<MonitoringTreatment>(initial?.treatment ?? 'alert');
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const words = monitoringKeywords(keywords, input);
  const valid = words.length > 0 && (!manualGroups || groupIds.length > 0);
  async function save() {
    if (!valid || busy) return;
    setBusy(true);
    try { await onSave({ keywords: words, groupIds: manualGroups ? groupIds : [], treatment }); setKeywords([]); setInput(''); setConfirm(false); }
    catch (e) { toast.error(e instanceof Error ? e.message : 'הפעלת הניטור נכשלה'); }
    finally { setBusy(false); }
  }
  const add = () => { setKeywords(words); setInput(''); };
  return <form dir="rtl" className="space-y-9" aria-label="יצירת ניטור" onSubmit={e => { e.preventDefault(); if (valid) { if (treatment === 'autopilot' || treatment === 'copilot') setConfirm(true); else void save(); } }}>
    <section className="space-y-4" aria-labelledby="monitor-search-title">
      <h2 id="monitor-search-title" className="flex items-center gap-3 text-xl font-semibold"><span className="text-muted-foreground">1</span>מה לחפש?</h2>
      <div className="flex items-center gap-2"><Input aria-label="מילות מפתח לניטור" className="h-12 min-w-0 flex-1 text-lg" placeholder="מילת מפתח או ביטוי" maxLength={80} value={input} onChange={e => setInput(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); add(); } }} /><Button type="button" variant="outline" size="icon" className="h-12 w-12 shrink-0" aria-label="הוספת ביטוי" disabled={!input.trim()} onClick={add}><Plus /></Button></div>
      {keywords.length > 0 && <div className="flex flex-wrap gap-2">{keywords.map(word => <span key={word} className="inline-flex max-w-full items-center gap-2 rounded-md bg-muted px-3 py-1 text-base"><span className="break-words">{word}</span><Button type="button" variant="ghost" size="icon-sm" aria-label={`הסרת ${word}`} onClick={() => setKeywords(values => values.filter(value => value !== word))}><X /></Button></span>)}</div>}
    </section>
    <section className="space-y-4" aria-labelledby="monitor-groups-title">
      <h2 id="monitor-groups-title" className="flex items-center gap-3 text-xl font-semibold"><span className="text-muted-foreground">2</span>איפה לנטר?</h2>
      <div className="flex items-center gap-2" role="radiogroup" aria-label="בחירת קבוצות לניטור"><Button type="button" role="radio" aria-checked={!manualGroups} variant={!manualGroups ? 'secondary' : 'outline'} className="h-12 flex-1 text-base" onClick={() => setManualGroups(false)}>כל הקבוצות</Button><Button type="button" role="radio" aria-checked={manualGroups} variant={manualGroups ? 'secondary' : 'outline'} className="h-12 flex-1 text-base" onClick={() => setManualGroups(true)}>בחירה ידנית</Button></div>
      {manualGroups && <div className="space-y-3"><div className="flex items-center gap-2"><Search className="h-5 w-5 shrink-0 text-muted-foreground" /><Input aria-label="חיפוש קבוצה" placeholder="חיפוש קבוצה" className="h-11 text-base" value={filter} onChange={e => setFilter(e.target.value)} /><Button type="button" variant="ghost" size="icon" title="רענון קבוצות" aria-label="רענון קבוצות" onClick={onRefresh}><RefreshCw /></Button></div>{loading && !groups.length && <p role="status" className="text-base text-muted-foreground">טוענים קבוצות…</p>}{error && !groups.length && <Button type="button" variant="outline" onClick={onRefresh}>טעינת קבוצות מחדש</Button>}<div className="max-h-60 overflow-y-auto">{groups.filter(group => group.name.includes(filter.trim())).map(group => <label key={group.id} className="flex min-h-12 items-center gap-3 border-b border-border py-2 text-base"><Checkbox checked={groupIds.includes(group.id)} onCheckedChange={checked => setGroupIds(values => checked === true ? [...new Set([...values, group.id])] : values.filter(id => id !== group.id))} /><span className="min-w-0 break-words">{group.name}</span></label>)}</div></div>}
    </section>
    <section className="space-y-4" aria-labelledby="monitor-mode-title">
      <h2 id="monitor-mode-title" className="flex items-center gap-3 text-xl font-semibold"><span className="text-muted-foreground">3</span>איך לפעול כשנמצאת התאמה?</h2>
      <div className="grid grid-cols-2 gap-3" role="radiogroup" aria-label="אופן הטיפול בהתאמה">{modes.map(mode => <Button key={mode.id} type="button" role="radio" aria-checked={treatment === mode.id} variant={treatment === mode.id ? 'secondary' : 'outline'} className="h-auto min-h-24 min-w-0 flex-col gap-2 whitespace-normal px-3 py-4 text-center" onClick={() => setTreatment(mode.id)}><mode.icon className="!h-6 !w-6" /><span className="text-lg font-semibold">{MONITORING_TREATMENTS[mode.id]}</span><span className="text-sm font-normal text-muted-foreground">{mode.hint}</span></Button>)}</div>
    </section>
    <div className="flex items-center justify-between gap-3 border-t border-border pt-5"><Button type="submit" variant="success" className="h-12 px-6 text-lg" disabled={!valid || busy}>{busy ? 'שומרים…' : 'הפעל ניטור'}</Button><Button type="button" variant="secondary" className="h-12 px-5 text-base" disabled={busy} onClick={onCancel}>ביטול</Button></div>
    <Dialog open={confirm} onOpenChange={setConfirm}><DialogContent dir="rtl"><DialogHeader><DialogTitle>{MONITORING_TREATMENTS[treatment]}</DialogTitle><DialogDescription className="text-base leading-7">הניטור יופעל והעדפת הטיפול תישמר במכשיר הזה. הפעלת ריטה מתבצעת מתוך הממצא עצמו: חצי אוטומט מכין טיוטה לאישור, וטייס אוטומטי דורש אישור נפרד לכל שיחה עד לסיומה. לא נשלחת הודעה בעקבות שמירת הניטור.</DialogDescription></DialogHeader><DialogFooter className="flex-row justify-between"><Button type="button" variant="success" disabled={busy} onClick={() => void save()}>אישור והפעלת ניטור</Button><Button type="button" variant="secondary" onClick={() => setConfirm(false)}>ביטול</Button></DialogFooter></DialogContent></Dialog>
  </form>;
}