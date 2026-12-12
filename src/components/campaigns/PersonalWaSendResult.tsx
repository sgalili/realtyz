import { Button } from '@/components/ui/button';
import { Check, Clock, Loader2, RefreshCw } from 'lucide-react';
import { personalWaResultState, personalWaResultTime, type PersonalWaSendResultJob } from '@/lib/personalWaSendResult';

export function PersonalWaSendResult({ jobs, busy, error, fallbackBody, onNew, onRefresh }: {
  jobs: PersonalWaSendResultJob[]; busy: boolean; error: string | null; fallbackBody: string; onNew: () => void; onRefresh: () => void;
}) {
  return <section aria-label="תוצאת השליחה" className="space-y-4">
    <h2 className="text-center text-lg font-bold">תוצאת הפעולה</h2>
    {busy && <p role="status" className="flex items-center justify-center gap-2"><Loader2 className="h-5 w-5 animate-spin" />בודק את תוצאת השליחה</p>}
    {error && <p role="alert" className="text-destructive">{error}</p>}
    {!jobs.length && !busy && <p className="whitespace-pre-wrap wa-message-content">{fallbackBody}</p>}
    {jobs.map(job => <article key={job.id} className="space-y-2 border-b border-border py-3">
      <div className="flex items-center justify-between gap-2"><h3 className="min-w-0 break-words font-semibold">{job.target}</h3><span className={`flex shrink-0 items-center gap-1 text-sm ${job.status === 'failed' ? 'text-destructive' : 'text-muted-foreground'}`}>{job.providerId ? <Check className="h-4 w-4" /> : <Clock className="h-4 w-4" />}{personalWaResultState(job)}</span></div>
      <p className="whitespace-pre-wrap break-words wa-message-content">{job.body}</p>
      <p className="text-sm text-muted-foreground">{job.providerId ? 'מועד קבלת ההודעה בוואטסאפ' : job.status === 'failed' ? 'מועד הניסיון' : 'מועד שליחה צפוי'}: {new Date(personalWaResultTime(job)).toLocaleString('he-IL', { timeZone: 'Asia/Jerusalem' })}</p>
      {job.error && <p className="break-words text-sm text-destructive">{job.error.replace(/\s*\([^)]*provider[^)]*\)/g, '')}</p>}
    </article>)}
    <div className="flex items-center justify-between gap-3"><Button type="button" variant="outline" onClick={onNew} disabled={busy}>חזרה לעריכה</Button><Button type="button" variant="ghost" size="icon" aria-label="רענון תוצאת השליחה" onClick={onRefresh}><RefreshCw className="h-5 w-5" /></Button></div>
  </section>;
}