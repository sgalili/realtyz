import { Button } from '@/components/ui/button';
import { useNavigate } from '@/lib/router-compat';
import { MessageCircle } from 'lucide-react';
import { Avatar, AvatarImage, AvatarFallback } from '@/components/ui/avatar';
import { Check, Clock, Loader2 } from 'lucide-react';
import { personalWaResultState, personalWaResultTime, personalWaResultError, type PersonalWaSendResultJob } from '@/lib/personalWaSendResult';

export function PersonalWaSendResult({ jobs, busy, error, fallbackBody }: {
  jobs: PersonalWaSendResultJob[]; busy: boolean; error: string | null; fallbackBody: string;
}) {
  const navigate = useNavigate();
  const accepted = jobs.filter(job => !!job.providerId);
  return <section aria-label="תוצאת השליחה" className="space-y-4">
    <h2 className="text-center text-lg font-bold">תוצאת הפעולה</h2>
    {busy && <p role="status" className="flex items-center justify-center gap-2"><Loader2 className="h-5 w-5 animate-spin" />בודק את תוצאת השליחה</p>}
    {error && <p role="alert" className="text-destructive">{error}</p>}
    {!jobs.length && !busy && <p className="whitespace-pre-wrap wa-message-content">{fallbackBody}</p>}
    {jobs.map(job => <article key={job.id} className="space-y-2 border-b border-border py-3">
      <div className="flex items-center justify-between gap-2"><div className="flex min-w-0 items-center gap-3"><Avatar className="h-12 w-12"><AvatarImage src={job.photo ?? undefined} alt={job.target} referrerPolicy="no-referrer" className="object-cover" /><AvatarFallback>{job.target.trim().slice(0, 1)}</AvatarFallback></Avatar><h3 className="min-w-0 break-words font-semibold">{job.target}</h3></div><span className={`flex shrink-0 items-center gap-1 text-sm ${job.status === 'failed' ? 'text-destructive' : 'text-muted-foreground'}`}>{job.providerId ? <Check className="h-4 w-4" /> : <Clock className="h-4 w-4" />}{personalWaResultState(job)}</span></div>
      <p className="whitespace-pre-wrap break-words wa-message-content">{job.body}</p>
      <p className="text-sm text-muted-foreground">{job.providerId ? 'מועד קבלת ההודעה בוואטסאפ' : job.status === 'failed' ? 'מועד הניסיון' : 'מועד שליחה צפוי'}: {new Date(personalWaResultTime(job)).toLocaleString('he-IL', { timeZone: 'Asia/Jerusalem' })}</p>
      {job.error && <p className="break-words text-sm text-destructive">{personalWaResultError(job.error)}</p>}
    </article>)}
    <div className="space-y-2 pt-2">{accepted.length>0&&<p className="text-center text-sm text-muted-foreground">ההודעות שנשלחו נמצאות בחלון הצ׳אטים של הוואטסאפ האישי</p>}<Button variant="ghost" className="w-full gap-2" onClick={()=>navigate('/inbox?section=personal')}><MessageCircle className="h-5 w-5"/>מעבר לצ׳אטים</Button></div>
  </section>;
}