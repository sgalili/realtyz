import { useState } from 'react';
import { useServerFn } from '@tanstack/react-start';
import { useAuth } from '@/hooks/useAuth';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { FEEDBACK_TOPICS, FEEDBACK_FILE_TYPES, feedbackDraftSchema, feedbackFileSchema } from '@/lib/appFeedbackPolicy';
import { supabase } from '@/integrations/supabase/client';
import type { z } from 'zod';
import { prepareAppFeedback, sendAppFeedback } from '@/lib/appFeedback.functions';
import { Loader2, Send, Paperclip, X } from 'lucide-react';

/** A light example under each topic: only how a sentence might start. */
const FEEDBACK_PLACEHOLDERS: Record<string, string> = {
  'משוב כללי': 'אהבתי את..., והייתי רוצה ש...',
  'תקלה באפליקציה': 'במסך ... לחצתי על ... ואז...',
  'ריטה והשיחות': 'ריטה ענתה ללקוח ש...',
  'קמפיינים ושליחה': 'שלחתי קמפיין ל... ו...',
  'נכסים ולקוחות': 'כשאני מוסיף נכס או לקוח...',
  'חיבורים וסנכרון': 'הוואטסאפ או הפייסבוק...',
  'חיובים וקרדיטים': 'ירדו לי קרדיטים על...',
  'בקשה לפיתוח': 'הייתי רוצה שתהיה אפשרות ל...',
  'נושא אחר': 'רציתי לספר ש...',
};

export function AppFeedback({onSent,topic:fixedTopic}:{onSent?:()=>void;topic?:string}={}) {
  const {user}=useAuth();
  const prepare=useServerFn(prepareAppFeedback); const send=useServerFn(sendAppFeedback);
  const [pickedTopic,setTopic]=useState(''); const topic=fixedTopic??pickedTopic; const [otherTopic,setOtherTopic]=useState(''); const [content,setContent]=useState('');
  const [preview,setPreview]=useState<Awaited<ReturnType<typeof prepareAppFeedback>>|null>(null);
  const [id,setId]=useState<string|null>(null); const [busy,setBusy]=useState(false); const [uploadingName,setUploadingName]=useState(''); const [error,setError]=useState(''); const [result,setResult]=useState('');
  const [attachments,setAttachments]=useState<z.infer<typeof feedbackFileSchema>[]>([]);
  async function upload(files:FileList|null){
    if(!user||!files)return;setBusy(true);change();
    try{
      if(attachments.length+files.length>5)throw new Error('ניתן לצרף עד חמישה קבצים');
      for(const file of Array.from(files)){
        if(!FEEDBACK_FILE_TYPES.includes(file.type)||file.size>5*1024*1024||!file.size)throw new Error('יש לבחור תמונה, מסמך PDF או קובץ טקסט עד 5 מגה');
        setUploadingName(file.name.slice(0,160));
        const path=`${user.id}/${crypto.randomUUID()}/${crypto.randomUUID()}`;
        const saved=await supabase.storage.from('app-feedback-files').upload(path,file,{contentType:file.type,upsert:false});
        if(saved.error)throw new Error('הקובץ לא הועלה. אפשר לנסות שוב');
        setAttachments(previous=>[...previous,{path,name:file.name.slice(0,160),type:file.type,size:file.size}]);
      }
    }catch(e){setError(e instanceof Error?e.message:'לא ניתן לצרף קבצים');}finally{setBusy(false);setUploadingName('');}
  }
  const change=()=>{setPreview(null);setId(null);setError('');setResult('');};
  async function removeFile(path:string){
    setBusy(true);change();
    try{const removed=await supabase.storage.from('app-feedback-files').remove([path]);if(removed.error)throw new Error('לא ניתן להסיר את הקובץ כרגע');setAttachments(previous=>previous.filter(file=>file.path!==path));}
    catch(e){setError(e instanceof Error?e.message:'לא ניתן להסיר את הקובץ');}finally{setBusy(false);}
  }
  async function submit(){
    const parsed=feedbackDraftSchema.safeParse({topic,otherTopic,content,attachments});
    if(!parsed.success){setError(parsed.error.issues[0]?.message ?? 'יש להשלים את הפידבק');return;}
    setBusy(true);setError('');
    try{
      if(!preview){setPreview(await prepare({data:parsed.data}));setId(crypto.randomUUID());}
      else if(id){const outcome=await send({data:{...parsed.data,id,confirmed:true,renderedBody:preview.body,recipients:preview.recipients.map(row=>row.id)}});setResult(outcome.whatsapp==='accepted'?'הפידבק והקבצים נשמרו ונכנסו לממשק הסופר אדמין. וואטסאפ אישר את בקשת השליחה, המסירה טרם אומתה.':outcome.whatsapp==='previous'?'הפידבק כבר נשמר. לא נשלחה הודעה נוספת.':'הפידבק והקבצים נשמרו ונכנסו לממשק הסופר אדמין. שליחת הוואטסאפ לא אומתה ולא תישלח שוב אוטומטית.');onSent?.();}
    }catch(e){setError(e instanceof Error?e.message:'לא ניתן לשלוח כרגע');}finally{setBusy(false);}
  }
  if(!user)return <section className="space-y-3" dir="rtl"><p>יש להתחבר כדי לשלוח פידבק.</p><Button asChild><a href="/auth">התחברות</a></Button></section>;
  return <section aria-label="פידבק" className="space-y-3" dir="rtl">
    {fixedTopic===undefined&&<Select value={topic} disabled={busy||!!result} onValueChange={value=>{change();setTopic(value);}}><SelectTrigger aria-label="נושא הפידבק"><SelectValue placeholder="בחירת נושא הפידבק" /></SelectTrigger><SelectContent dir="rtl">{FEEDBACK_TOPICS.map(value=><SelectItem key={value} value={value}>{value}</SelectItem>)}</SelectContent></Select>}
    {topic&&<div className={topic==='נושא אחר'?'grid grid-cols-1 gap-3 sm:grid-cols-[minmax(8rem,1fr)_2fr]':'space-y-3'}>{topic==='נושא אחר'&&<Input aria-label="שם הנושא" placeholder="שם הנושא" maxLength={120} disabled={busy||!!result} value={otherTopic} onChange={e=>{change();setOtherTopic(e.target.value);}} />}<div className="relative [&_button]:!text-[#54656f]/70"><Textarea aria-label="תוכן הפידבק" placeholder={FEEDBACK_PLACEHOLDERS[topic] ?? 'כתבו כאן...'} maxLength={3000} rows={5} className="pb-11" disabled={busy||!!result} value={content} onChange={e=>{change();setContent(e.target.value);}} />{!result&&<label title="צירוף קבצים" className={`absolute bottom-2 right-12 flex h-10 w-10 items-center justify-center text-[#54656f]/70 hover:text-foreground ${busy?'pointer-events-none opacity-50':'cursor-pointer'}`}><Paperclip className="h-[22px] w-[22px]"/><input type="file" className="sr-only" aria-label="צירוף קבצים לפידבק" multiple accept={FEEDBACK_FILE_TYPES.join(',')} disabled={busy} onChange={event=>{void upload(event.target.files);event.target.value='';}}/></label>}</div></div>}
    {uploadingName&&<div role="status" aria-label="מעלה קובץ" className="flex items-center gap-2 text-sm text-muted-foreground"><span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-border bg-muted"><Loader2 className="h-4 w-4 animate-spin" aria-hidden/></span><span className="min-w-0 truncate">{uploadingName}</span></div>}
    {attachments.length>0&&<div className="space-y-1">{attachments.map(file=><div key={file.path} className="flex items-center justify-between gap-2 text-sm"><span className="min-w-0 break-words">{file.name}</span><Button variant="ghost" size="icon" aria-label={`הסרת ${file.name}`} disabled={busy} onClick={()=>void removeFile(file.path)}><X className="h-4 w-4"/></Button></div>)}</div>}
    {preview&&!result&&<div className="space-y-2 border-y border-border py-3"><p className="font-medium">האם לשלוח עכשיו בוואטסאפ אל {preview.recipients.map(row=>row.name).join(', ')} ולהוסיף הודעה בממשק?</p><p className="whitespace-pre-wrap break-words text-sm">{preview.body}</p></div>}
    {error&&<p role="alert" className="text-sm text-destructive">{error}</p>}{result&&<p role="status" className="text-sm">{result}</p>}
    {topic&&!result&&(content.trim()||preview)&&<div className="-mt-1.5 flex justify-between gap-2">{preview&&<Button variant="outline" disabled={busy} onClick={()=>setPreview(null)}>חזרה לעריכה</Button>}<Button className="ms-auto" variant={preview?'destructive':'success'} disabled={busy||!content.trim()||(topic==='נושא אחר'&&!otherTopic.trim())} onClick={()=>void submit()}>{busy?<Loader2 className="h-4 w-4 animate-spin"/>:<Send className="h-4 w-4"/>}{preview?'כן, שליחת הפידבק הזה':'המשך לאישור'}</Button></div>}
    {result&&<Button variant="outline" onClick={()=>{change();setTopic('');setOtherTopic('');setContent('');setAttachments([]);}}>פידבק נוסף</Button>}
  </section>;
}