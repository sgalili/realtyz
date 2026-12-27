import { Button } from '@/components/ui/button';
import { useNavigate } from '@/lib/router-compat';
import { MessageCircle } from 'lucide-react';
import { Avatar, AvatarImage, AvatarFallback } from '@/components/ui/avatar';
import { Check, Clock, Loader2, Trash2 } from 'lucide-react';
import { personalWaResultState, personalWaResultTime, personalWaResultError, type PersonalWaSendResultJob } from '@/lib/personalWaSendResult';

export function PersonalWaSendResult({ jobs, busy, error, fallbackBody: _fallbackBody, onDeleteGroup }: {
  jobs: PersonalWaSendResultJob[]; busy: boolean; error: string | null; fallbackBody: string; onDeleteGroup?: (job: PersonalWaSendResultJob) => void;
}) {
  const navigate = useNavigate();
  const accepted = jobs.filter(job => !!job.providerId);
  return <section aria-label="תוצאת השליחה" className="space-y-4">
    {busy && <p role="status" className="flex items-center justify-center gap-2"><Loader2 className="h-5 w-5 animate-spin" />בודק את תוצאת השליחה</p>}
    {error && <p role="alert" className="rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive">{error}</p>}
    {!jobs.length && !busy && !error && <p role="status" className="text-sm text-muted-foreground">ממתין לאימות תוצאת השליחה</p>}
    {jobs.map(job => <article key={job.id} className="space-y-3 rounded-xl border border-border bg-background p-3 shadow-sm">
      <div className="flex items-center justify-between gap-2"><div className="flex min-w-0 items-center gap-3"><Avatar className="h-11 w-11"><AvatarImage src={job.photo ?? undefined} alt={job.target} referrerPolicy="no-referrer" className="object-cover" /><AvatarFallback>{job.target.trim().slice(0, 1)}</AvatarFallback></Avatar><div className="min-w-0"><h3 className="break-words font-semibold">{job.target}</h3><p className="text-xs text-muted-foreground">{new Date(personalWaResultTime(job)).toLocaleString('he-IL', { timeZone: 'Asia/Jerusalem', dateStyle: 'short', timeStyle: 'short' })}</p></div></div><span className={`flex shrink-0 items-center gap-1 rounded-full px-2 py-1 text-xs font-semibold ${job.status === 'failed' ? 'bg-destructive/10 text-destructive' : job.providerId ? 'bg-success/10 text-success' : 'bg-muted text-muted-foreground'}`}>{job.providerId ? <Check className="h-4 w-4" /> : <Clock className="h-4 w-4" />}{personalWaResultState(job)}</span></div>
      <p className="whitespace-pre-wrap break-words rounded-lg bg-muted/40 p-3 text-sm wa-message-content">{job.body}</p>
      {job.error && <p className="break-words text-sm text-destructive">{personalWaResultError(job.error)}</p>}
      {job.status === 'failed' && onDeleteGroup && /@g\.us$/.test(job.targetRef ?? '') && <Button type="button" variant="outline" size="sm" className="gap-1.5 border-destructive/40 text-destructive hover:bg-destructive/5 hover:text-destructive" onClick={() => onDeleteGroup(job)}><Trash2 className="h-4 w-4" aria-hidden />מחיקת הקבוצה מכל המערכת</Button>}
    </article>)}
    <div className="space-y-2 pt-2">{accepted.length>0&&<p className="text-center text-sm text-muted-foreground">ההודעות שנשלחו נמצאות בחלון הלקוחות בצ׳אטים</p>}<Button variant="success" className="h-11 w-full gap-2" onClick={()=>navigate('/inbox?section=leads')}><MessageCircle className="h-5 w-5"/>מעבר לצ׳אטים</Button></div>
  </section>;
}