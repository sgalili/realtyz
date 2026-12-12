import { useState } from 'react';
import { useServerFn } from '@tanstack/react-start';
import { useAuth } from '@/hooks/useAuth';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { FEEDBACK_TOPICS, feedbackDraftSchema } from '@/lib/appFeedbackPolicy';
import { prepareAppFeedback, sendAppFeedback } from '@/lib/appFeedback.functions';
import { Loader2, Send } from 'lucide-react';

export function AppFeedback() {
  const {user}=useAuth();
  const prepare=useServerFn(prepareAppFeedback); const send=useServerFn(sendAppFeedback);
  const [topic,setTopic]=useState(''); const [otherTopic,setOtherTopic]=useState(''); const [content,setContent]=useState('');
  const [preview,setPreview]=useState<Awaited<ReturnType<typeof prepareAppFeedback>>|null>(null);
  const [id,setId]=useState<string|null>(null); const [busy,setBusy]=useState(false); const [error,setError]=useState(''); const [result,setResult]=useState('');
  const change=()=>{setPreview(null);setId(null);setError('');setResult('');};
  async function submit(){
    const parsed=feedbackDraftSchema.safeParse({topic,otherTopic,content});
    if(!parsed.success){setError(parsed.error.issues[0]?.message ?? 'יש להשלים את הפידבק');return;}
    setBusy(true);setError('');
    try{
      if(!preview){setPreview(await prepare({data:parsed.data}));setId(crypto.randomUUID());}
      else if(id){const outcome=await send({data:{...parsed.data,id,confirmed:true,renderedBody:preview.body,recipients:preview.recipients.map(row=>row.id)}});setResult(outcome.whatsapp==='accepted'?'הפידבק נשמר ונכנס לממשק הסופר אדמין. וואטסאפ אישר את בקשת השליחה, המסירה טרם אומתה.':outcome.whatsapp==='previous'?'הפידבק כבר נשמר. לא נשלחה הודעה נוספת.':'הפידבק נשמר ונכנס לממשק הסופר אדמין. שליחת הוואטסאפ לא אומתה ולא תישלח שוב אוטומטית.');}
    }catch(e){setError(e instanceof Error?e.message:'לא ניתן לשלוח כרגע');}finally{setBusy(false);}
  }
  if(!user)return <section className="space-y-3" dir="rtl"><h2 className="text-lg font-bold">פידבק</h2><p>יש להתחבר כדי לשלוח פידבק.</p><Button asChild><a href="/auth">התחברות</a></Button></section>;
  return <section aria-label="פידבק" className="space-y-3" dir="rtl"><h2 className="text-lg font-bold">פידבק</h2>
    <Select value={topic} disabled={busy||!!result} onValueChange={value=>{change();setTopic(value);}}><SelectTrigger aria-label="נושא הפידבק"><SelectValue placeholder="בחירת נושא הפידבק" /></SelectTrigger><SelectContent dir="rtl">{FEEDBACK_TOPICS.map(value=><SelectItem key={value} value={value}>{value}</SelectItem>)}</SelectContent></Select>
    {topic&&<div className={topic==='נושא אחר'?'grid grid-cols-1 gap-3 sm:grid-cols-[minmax(8rem,1fr)_2fr]':'space-y-3'}>{topic==='נושא אחר'&&<Input aria-label="שם הנושא" placeholder="שם הנושא" maxLength={120} disabled={busy||!!result} value={otherTopic} onChange={e=>{change();setOtherTopic(e.target.value);}} />}<Textarea aria-label="תוכן הפידבק" placeholder="המשוב, התקלה או הבקשה שלך" maxLength={3000} rows={5} disabled={busy||!!result} value={content} onChange={e=>{change();setContent(e.target.value);}} /></div>}
    {preview&&!result&&<div className="space-y-2 border-y border-border py-3"><p className="font-medium">האם לשלוח עכשיו בוואטסאפ אל {preview.recipients.map(row=>row.name).join(', ')} ולהוסיף הודעה בממשק?</p><p className="whitespace-pre-wrap break-words text-sm">{preview.body}</p></div>}
    {error&&<p role="alert" className="text-sm text-destructive">{error}</p>}{result&&<p role="status" className="text-sm">{result}</p>}
    {topic&&!result&&<div className="flex justify-between gap-2">{preview&&<Button variant="outline" disabled={busy} onClick={()=>setPreview(null)}>חזרה לעריכה</Button>}<Button variant={preview?'destructive':'success'} disabled={busy||!content.trim()||(topic==='נושא אחר'&&!otherTopic.trim())} onClick={()=>void submit()}>{busy?<Loader2 className="h-4 w-4 animate-spin"/>:<Send className="h-4 w-4"/>}{preview?'כן, שליחת הפידבק הזה':'המשך לאישור'}</Button></div>}
  </section>;
}