import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useServerFn } from '@tanstack/react-start';
import type { Database } from '@/integrations/supabase/types';
import { actOnMonitorMatch,readMonitorConversation } from '@/lib/fbMonitor.functions';
import { MONITOR_MODES,facebookSourceUrl } from '@/lib/fbMonitorPolicy';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Textarea } from '@/components/ui/textarea';
import { Dialog,DialogContent,DialogHeader,DialogTitle } from '@/components/ui/dialog';
import { ExternalLink,MessageCircle,Sparkles,Send,ChevronDown,ChevronUp } from 'lucide-react';
import { toast } from 'sonner';
type Match=Database['public']['Tables']['fb_monitor_matches']['Row'];
export function FbMonitorFinding({match,labels,expanded,onExpand,onSaved,paused = false}:{paused?:boolean;match:Match;labels:string[];expanded:boolean;onExpand:()=>void;onSaved:()=>void}){
 const act=useServerFn(actOnMonitorMatch);const read=useServerFn(readMonitorConversation);const [text,setText]=useState<string|null>(null);const [busy,setBusy]=useState(false);const [confirm,setConfirm]=useState(false);
 const [selfReply,setSelfReply]=useState(false);
 const [channel,setChannel]=useState<'messenger'|'comment'>(match.thread_id?'messenger':'comment');
 const conversation=useQuery({queryKey:['fb-monitor-conversation',match.workspace_owner_id,match.id,match.updated_at],enabled:expanded,queryFn:()=>read({data:{workspace:match.workspace_owner_id,id:match.id}}),refetchInterval:expanded?5000:false});
 const action=async(data:{action:'mode'|'draft'|'send'|'dismiss';mode?:'manual'|'autopilot'|'copilot';channel?:'messenger'|'comment';confirmed?:boolean;text?:string;version?:number;requestKey?:string})=>{setBusy(true);try{await act({data:{...data,workspace:match.workspace_owner_id,id:match.id}});setText(data.action==='mode'&&data.mode==='manual'?'':null);onSaved();await conversation.refetch();if(data.action==='send'||(data.action==='mode'&&data.mode==='autopilot'))toast.success('הפעולה הועברה לשליחה; ממתין לאישור פייסבוק');}catch(e){toast.error(e instanceof Error?e.message:'הפעולה נכשלה');}finally{setBusy(false);}};
 const source=facebookSourceUrl(match.permalink);const draft=text??match.draft_message??'';const inflight=(conversation.data?.outbox??[]).some(o=>['queued','sending','uncertain'].includes(o.status));
 return <article className="rounded-lg border border-border bg-card p-4 space-y-3 min-w-0">
 <div className="flex items-start justify-between gap-3"><div className="min-w-0"><h3 className="font-semibold break-words">{match.author_name||'שם לא זמין'}</h3><p className="text-sm text-muted-foreground break-words">{match.group_name||match.post_title||'פוסט פייסבוק'}</p></div><Badge variant="outline">{{new:'חדש',sent:'נשלח',dismissed:'נדחה',failed:'נכשל'}[match.status]??match.status}</Badge></div>
 <p className="text-sm whitespace-pre-wrap break-words">{match.content}</p><div className="flex flex-wrap gap-1.5">{labels.map(label=><Badge key={label} variant="secondary">{label}</Badge>)}</div>
 <div className="flex items-center justify-between gap-2"><div className="flex gap-2">{source&&<Button variant="ghost" size="sm" asChild><a href={source} target="_blank" rel="noopener noreferrer"><ExternalLink className="size-4"/>מקור</a></Button>}{match.thread_id&&<Button variant="ghost" size="sm" asChild><a href={`https://www.facebook.com/messages/t/${match.thread_id}`} target="_blank" rel="noopener noreferrer"><MessageCircle className="size-4"/>מסנג׳ר</a></Button>}</div><Button variant="outline" size="sm" onClick={onExpand}>{expanded?<ChevronUp className="size-4"/>:<ChevronDown className="size-4"/>}שיחה וריטה</Button></div>
 {expanded&&<div className="border-t border-border pt-3 space-y-3">
 <div className="flex flex-wrap gap-1">{Object.entries(MONITOR_MODES).map(([mode,label])=><Button key={mode} size="sm" variant={match.mode===mode?'default':'ghost'} disabled={busy||paused} onClick={()=>{setSelfReply(false);if(mode==='autopilot')setConfirm(true);else void action({action:'mode',mode:mode as 'manual'|'copilot'});}}>{mode==='manual'?'מענה ידני':label}</Button>)}<Button variant={selfReply?'secondary':'ghost'} size="sm" disabled={busy||paused} onClick={()=>{setSelfReply(true);setText('');void action({action:'mode',mode:'manual'});}}>מענה בשמי</Button></div><p className="text-sm text-muted-foreground">{selfReply?'התוכן נכתב ונשלח בשמך ללא ריטה.':match.mode==='copilot'?'ריטה מכינה טיוטה בלבד. אישור השליחה חל על התשובה המוצגת.':match.mode==='autopilot'?'ריטה ממשיכה באותה שיחה לפי ההסכמה שניתנה. עצירה חוסמת תגובות חדשות.':'בדיקת הממצא וכתיבת תשובה ידנית. לא נשלח דבר ללא אישורך.'}</p>
 {(conversation.data?.turns??[]).map(turn=><div key={turn.id} className="text-sm whitespace-pre-wrap break-words border-s-2 border-border ps-3"><span className="text-xs text-muted-foreground">{turn.direction==='outbound'?'נשלח':'התקבל'} · {new Date(turn.created_at).toLocaleString('he-IL')}</span><p>{turn.content}</p></div>)}
 {conversation.isError&&<p className="text-sm text-destructive">לא ניתן לטעון את השיחה</p>}
 {(conversation.data?.outbox??[]).filter(o=>o.status!=='sent').map(o=><p key={o.id} className="text-sm text-muted-foreground">{{queued:'ממתין לשליחה',sending:'ממתין לאישור פייסבוק',failed:'השליחה נכשלה',uncertain:'השליחה לא אומתה; אין לשלוח שוב לפני בדיקה'}[o.status]??o.status}{o.error?` · ${o.error}`:''}</p>)}
 {match.last_error&&<p className="text-sm text-destructive">{match.last_error}</p>}
 {match.next_step&&<p className="text-sm"><span className="font-semibold">השלב הבא: </span>{match.next_step}</p>}
 <div className="flex gap-1"><Button size="sm" variant={channel==='messenger'?'secondary':'ghost'} onClick={()=>setChannel('messenger')}>מסנג׳ר</Button>{match.source_kind==='comment'&&<Button size="sm" variant={channel==='comment'?'secondary':'ghost'} onClick={()=>setChannel('comment')}>תגובה בפוסט</Button>}</div>
 <Textarea aria-label="תוכן התשובה" value={draft} onChange={e=>setText(e.target.value)} rows={3} maxLength={4000} placeholder="התשובה שלך"/>
 <div className="flex flex-wrap justify-between gap-2"><Button variant="outline" size="sm" disabled={busy||paused||inflight} onClick={()=>action({action:'draft'})}><Sparkles className="size-4"/>הצעה של ריטה</Button><Button size="sm" variant="success" disabled={busy||paused||inflight||!draft.trim()||(channel==='messenger'?!match.thread_id:match.source_kind!=='comment')} onClick={()=>action({action:'send',channel,confirmed:true,text:draft,version:match.draft_version,requestKey:crypto.randomUUID()})}><Send className="size-4"/>{match.mode==='copilot'?'אשר ושלח':'שלח'}</Button></div>
 {!match.thread_id&&<p className="text-sm text-muted-foreground">לא זוהה יעד מסנג׳ר ודאי. אפשר לפנות דרך קישור המקור.</p>}
 <Button variant="ghost" size="sm" disabled={busy} onClick={()=>action({action:'dismiss'})}>דחיית הממצא</Button>
 </div>}
 <Dialog open={confirm} onOpenChange={setConfirm}><DialogContent dir="rtl" className="max-w-md"><DialogHeader><DialogTitle>הפעלת טייס אוטומטי לשיחה</DialogTitle></DialogHeader><p className="text-sm">ריטה תשלח הודעה ותמשיך להשיב אוטומטית בשיחה הזו לפי הנחיות המערכת. ניתן לעצור בכל עת במעבר למענה ידני.</p><div className="flex justify-between gap-2"><Button variant="ghost" onClick={()=>setConfirm(false)}>ביטול</Button><Button variant="success" disabled={busy||paused} onClick={()=>{setConfirm(false);void action({action:'mode',mode:'autopilot',confirmed:true});}}>אישור והפעלה</Button></div></DialogContent></Dialog>
 </article>;
}
