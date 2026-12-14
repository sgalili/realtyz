import { useState } from 'react';
import { Plus, X, Search, RefreshCw, Sparkles, ChevronDown } from 'lucide-react';
import type { ReactNode } from 'react';
import { isFreeQuery } from '@/lib/monitorAiSearch';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Checkbox } from '@/components/ui/checkbox';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from '@/components/ui/dialog';
import { monitoringKeywords, MONITORING_TREATMENTS, type MonitoringTreatment } from '@/lib/monitoringPresentation';
import { toast } from 'sonner';
import { ActivityModeCubes } from '@/components/campaigns/ActivityModeCubes';
import { activityChoiceToTreatment, treatmentToActivityChoice } from '@/lib/activityMode';

export type MonitoringFormValue = { keywords: string[]; groupIds: string[]; treatment: MonitoringTreatment };
export function MonitoringRuleForm({ initial, groups, loading = false, error = false, onRefresh, onSave, onCancel, monitors }: {
  monitors?: ReactNode;
  initial?: MonitoringFormValue; groups: Array<{ id: string; name: string }>; loading?: boolean; error?: boolean;
  onRefresh: () => void; onSave: (value: MonitoringFormValue) => Promise<void>; onCancel: () => void;
}) {
  const [keywords, setKeywords] = useState(initial?.keywords ?? []);
  const [input, setInput] = useState('');
  const [groupIds, setGroupIds] = useState(initial?.groupIds ?? []);
  const [manualGroups, setManualGroups] = useState(!!initial?.groupIds.length);
  const [filter, setFilter] = useState('');
  const [treatment, setTreatment] = useState<MonitoringTreatment>(initial?.treatment ?? 'copilot');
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
  const [whereOpen, setWhereOpen] = useState(false);
  const whereText = !manualGroups ? 'כל הקבוצות' : groupIds.length ? `${groupIds.length} קבוצות נבחרו` : 'בחירה ידנית';
  return <form dir="rtl" className="space-y-6" aria-label="יצירת ניטור" onSubmit={e => { e.preventDefault(); if (valid) { if (treatment !== 'alert') setConfirm(true); else void save(); } }}>
    <section className="space-y-3">
      <div className="flex items-center gap-2"><div className="relative min-w-0 flex-1"><Sparkles className="pointer-events-none absolute right-3 top-1/2 h-5 w-5 -translate-y-1/2 text-primary" aria-hidden /><Input aria-label="מילות מפתח לניטור" className="h-12 min-w-0 pr-10 text-lg" placeholder="חיפוש חופשי AI" maxLength={300} value={input} onChange={e => setInput(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); add(); } }} /></div><Button type="button" variant="outline" size="icon" className="h-12 w-12 shrink-0" aria-label="הוספת ביטוי" disabled={!input.trim()} onClick={add}><Plus /></Button></div>
      {words.some(isFreeQuery) && <p className="text-sm text-muted-foreground">ריטה תסיק מהתיאור את מילות המפתח ותבדוק כל הודעה לפי המשמעות.</p>}
      {keywords.length > 0 && <div className="flex flex-wrap gap-2">{keywords.map(word => <span key={word} className="inline-flex max-w-full items-center gap-2 rounded-md bg-muted px-3 py-1 text-base"><span className="break-words">{isFreeQuery(word) && <Sparkles className="me-1 inline h-4 w-4 text-primary" aria-label="חיפוש חופשי AI" />}{word}</span><Button type="button" variant="ghost" size="icon-sm" aria-label={`הסרת ${word}`} onClick={() => setKeywords(values => values.filter(value => value !== word))}><X /></Button></span>)}</div>}
      {monitors}
    </section>
    <section className="space-y-3">
      <button type="button" aria-label="איפה לנטר" aria-expanded={whereOpen} className="flex h-12 w-full items-center justify-between gap-2 rounded-md border border-input bg-background px-3 text-right text-lg" onClick={() => setWhereOpen(open => !open)}><span className={manualGroups || keywords.length || input ? 'text-foreground' : 'text-muted-foreground'}>{manualGroups || whereOpen ? whereText : 'איפה לנטר'}</span><ChevronDown className={`h-5 w-5 shrink-0 text-muted-foreground transition-transform ${whereOpen ? 'rotate-180' : ''}`} /></button>
      {whereOpen && <div className="space-y-3 rounded-lg border border-border bg-card p-3">
        <div className="flex items-center gap-2" role="radiogroup" aria-label="בחירת קבוצות לניטור"><Button type="button" role="radio" aria-checked={!manualGroups} variant={!manualGroups ? 'secondary' : 'outline'} className="h-12 flex-1 text-base" onClick={() => { setManualGroups(false); setWhereOpen(false); }}>כל הקבוצות</Button><Button type="button" role="radio" aria-checked={manualGroups} variant={manualGroups ? 'secondary' : 'outline'} className="h-12 flex-1 text-base" onClick={() => setManualGroups(true)}>בחירה ידנית</Button></div>
        {manualGroups && <div className="space-y-3"><div className="flex items-center gap-2"><Search className="h-5 w-5 shrink-0 text-muted-foreground" /><Input aria-label="חיפוש קבוצה" placeholder="חיפוש קבוצה" className="h-11 text-base" value={filter} onChange={e => setFilter(e.target.value)} /><Button type="button" variant="ghost" size="icon" title="רענון קבוצות" aria-label="רענון קבוצות" onClick={onRefresh}><RefreshCw /></Button></div>{loading && !groups.length && <p role="status" className="text-base text-muted-foreground">טוענים קבוצות…</p>}{error && !groups.length && <Button type="button" variant="outline" onClick={onRefresh}>טעינת קבוצות מחדש</Button>}<div className="max-h-60 overflow-y-auto">{groups.filter(group => group.name.includes(filter.trim())).map(group => <label key={group.id} className="flex min-h-12 items-center gap-3 border-b border-border py-2 text-base"><Checkbox checked={groupIds.includes(group.id)} onCheckedChange={checked => setGroupIds(values => checked === true ? [...new Set([...values, group.id])] : values.filter(id => id !== group.id))} /><span className="min-w-0 break-words">{group.name}</span></label>)}</div></div>}
      </div>}
    </section>
    <section className="space-y-3" aria-labelledby="monitor-mode-title">
      <h2 id="monitor-mode-title" className="text-lg font-semibold">איך לפעול כשנמצאת התאמה?</h2>
      <ActivityModeCubes label="אופן הטיפול בהתאמה" value={treatmentToActivityChoice(treatment)} onChange={choice => setTreatment(activityChoiceToTreatment(choice))} />
    </section>
    {!valid && <p role="status" className="text-base text-muted-foreground">{words.length === 0 ? 'כדי להפעיל, כתבו מה לחפש' : 'כדי להפעיל, בחרו לפחות קבוצה אחת באיפה לנטר'}</p>}
    <div className="flex items-center justify-between gap-3 border-t border-border pt-5"><Button type="submit" variant="success" className="h-12 px-6 text-lg" disabled={!valid || busy}>{busy ? 'שומרים…' : 'הפעל ניטור'}</Button><Button type="button" variant="secondary" className="h-12 px-5 text-base" disabled={busy} onClick={onCancel}>ביטול</Button></div>
    <Dialog open={confirm} onOpenChange={setConfirm}><DialogContent dir="rtl"><DialogHeader><DialogTitle>{MONITORING_TREATMENTS[treatment]}</DialogTitle><DialogDescription className="text-base leading-7">הניטור יופעל והעדפת הטיפול תישמר במכשיר הזה. הפעלת ריטה מתבצעת מתוך הממצא עצמו: חצי אוטומט מכין טיוטה לאישור, ואוטומטי דורש אישור נפרד לכל שיחה עד לסיומה. לא נשלחת הודעה בעקבות שמירת הניטור.</DialogDescription></DialogHeader><DialogFooter className="flex-row justify-between"><Button type="button" variant="success" disabled={busy} onClick={() => void save()}>אישור והפעלת ניטור</Button><Button type="button" variant="secondary" onClick={() => setConfirm(false)}>ביטול</Button></DialogFooter></DialogContent></Dialog>
  </form>;
}