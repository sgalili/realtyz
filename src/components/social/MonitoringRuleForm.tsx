import { useState } from 'react';
import { Plus, X, Sparkles } from 'lucide-react';
import type { ReactNode } from 'react';
import { isFreeQuery } from '@/lib/monitorAiSearch';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from '@/components/ui/dialog';
import { monitoringKeywords, MONITORING_TREATMENTS, type MonitoringTreatment } from '@/lib/monitoringPresentation';
import { toast } from 'sonner';
import { MonitorSettings, type MonitorGroup, type ScanDays } from './MonitorSettings';

export type MonitoringFormValue = { keywords: string[]; groupIds: string[]; treatment: MonitoringTreatment; days: ScanDays };
/** New monitor: the search field first; its own settings (groups, scan window, handling) show only once something is typed. */
export function MonitoringRuleForm({ initial, groups, loading = false, error = false, onRefresh, onSave, onCancel, monitors }: {
  monitors?: ReactNode;
  initial?: Partial<MonitoringFormValue> & { keywords: string[] }; groups: MonitorGroup[]; loading?: boolean; error?: boolean;
  onRefresh: () => void; onSave: (value: MonitoringFormValue) => Promise<void>; onCancel: () => void;
}) {
  const [keywords, setKeywords] = useState(initial?.keywords ?? []);
  const [input, setInput] = useState('');
  const [settings, setSettings] = useState({ groupIds: initial?.groupIds ?? [], days: initial?.days ?? 1 as ScanDays, treatment: initial?.treatment ?? 'copilot' as MonitoringTreatment });
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const words = monitoringKeywords(keywords, input);
  const valid = words.length > 0;
  const treatment = settings.treatment;
  async function save() {
    if (!valid || busy) return;
    setBusy(true);
    try { await onSave({ keywords: words, ...settings }); setKeywords([]); setInput(''); setConfirm(false); }
    catch (e) { toast.error(e instanceof Error ? e.message : 'הפעלת הניטור נכשלה'); }
    finally { setBusy(false); }
  }
  const add = () => { setKeywords(words); setInput(''); };
  return <form dir="rtl" className="space-y-4" aria-label="יצירת ניטור" onSubmit={e => { e.preventDefault(); if (valid) { if (treatment !== 'alert') setConfirm(true); else void save(); } }}>
    <div className="flex items-center gap-2"><div className="relative min-w-0 flex-1"><Sparkles className="pointer-events-none absolute right-3 top-1/2 h-5 w-5 -translate-y-1/2 text-primary" aria-hidden /><Input aria-label="מילות מפתח לניטור" className="h-12 min-w-0 pr-10 text-lg" placeholder="מילות מפתח לחיפוש וניטור בקבוצות" maxLength={300} value={input} onChange={e => setInput(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); add(); } }} /></div><Button type="button" variant="outline" size="icon" className="h-12 w-12 shrink-0" aria-label="הוספת ביטוי" disabled={!input.trim()} onClick={add}><Plus /></Button></div>
    {words.some(isFreeQuery) && <p className="text-sm text-muted-foreground">ריטה תסיק מהתיאור את מילות המפתח ותבדוק כל הודעה לפי המשמעות.</p>}
    {keywords.length > 0 && <div className="flex flex-wrap gap-2">{keywords.map(word => <span key={word} className="inline-flex max-w-full items-center gap-2 rounded-md bg-muted px-3 py-1 text-base"><span className="break-words">{isFreeQuery(word) && <Sparkles className="me-1 inline h-4 w-4 text-primary" aria-label="חיפוש חופשי AI" />}{word}</span><Button type="button" variant="ghost" size="icon-sm" aria-label={`הסרת ${word}`} onClick={() => setKeywords(values => values.filter(value => value !== word))}><X /></Button></span>)}</div>}
    {(valid || !!initial) && <>
      <MonitorSettings isNew={!initial} value={settings} onChange={setSettings} groups={groups} loading={loading} error={error} onRefresh={onRefresh} />
      <div className="flex items-center justify-between gap-3"><Button type="submit" variant="success" className="h-12 px-6 text-lg" disabled={!valid || busy}>{busy ? 'שומרים…' : initial ? 'שמירת הניטור' : 'הפעל ניטור'}</Button><Button type="button" variant="secondary" className="h-12 px-5 text-base" disabled={busy} onClick={() => { setKeywords([]); setInput(''); onCancel(); }}>ביטול</Button></div>
    </>}
    {monitors}
    <Dialog open={confirm} onOpenChange={setConfirm}><DialogContent dir="rtl"><DialogHeader><DialogTitle>{MONITORING_TREATMENTS[treatment]}</DialogTitle><DialogDescription className="text-base leading-7">הניטור יופעל ואופן הטיפול יישמר בניטור עצמו. הפעלת ריטה מתבצעת מתוך הממצא עצמו: חצי אוטומט מכין טיוטה לאישור, ואוטומטי דורש אישור נפרד לכל שיחה עד לסיומה. לא נשלחת הודעה בעקבות שמירת הניטור.</DialogDescription></DialogHeader><DialogFooter className="flex-row justify-between"><Button type="button" variant="success" disabled={busy} onClick={() => void save()}>אישור והפעלת ניטור</Button><Button type="button" variant="secondary" onClick={() => setConfirm(false)}>ביטול</Button></DialogFooter></DialogContent></Dialog>
  </form>;
}
