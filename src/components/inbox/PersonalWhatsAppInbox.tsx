import { useEffect, useRef, useState } from 'react';
import { MediaMessage } from './MediaMessage';
import { useServerFn } from '@tanstack/react-start';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useAuth } from '@/hooks/useAuth';
import { useSearchParams } from '@/lib/router-compat';
import { getPersonalWaChats } from '@/lib/personalWaChats.functions';
import { mergePersonalWaChatMessages, personalWaChatKey } from '@/lib/personalWaChats';
import { getPersonalWaAccounts } from '@/lib/personalWhatsAppAccounts.functions';
import { launchPersonalWaCampaign } from '@/lib/personalWhatsAppCampaign.functions';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Avatar, AvatarFallback } from '@/components/ui/avatar';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from '@/components/ui/dialog';
import { ChatComposerForm, ChatComposerField, ChatSendButton, chatComposerInputClass } from '@/components/chat/ChatComposer';
import { ArrowRight, MessageCircle, Send, Loader2, Search } from 'lucide-react';

export function PersonalWhatsAppInbox({ active, paneOnly = false }: { active: boolean; paneOnly?: boolean }) {
  const {user}=useAuth();const [params,setParams]=useSearchParams();const client=useQueryClient();
  const read=useServerFn(getPersonalWaChats);const readAccounts=useServerFn(getPersonalWaAccounts);const launch=useServerFn(launchPersonalWaCampaign);
  const [limit,setLimit]=useState(0);const [count,setCount]=useState(100);const [messagePage,setMessagePage]=useState(0);const [search,setSearch]=useState('');const [body,setBody]=useState('');const [busy,setBusy]=useState(false);const [confirm,setConfirm]=useState(false);const [origin,setOrigin]=useState(false);const [sendError,setSendError]=useState<string|null>(null);
  const instance=params.get('instance');const chat=params.get('waChat');
  const accounts=useQuery({queryKey:['personal-wa-accounts',user?.id],queryFn:()=>readAccounts(),enabled:active&&!!user,staleTime:30000});
  const list=useQuery({queryKey:['personal-wa-chats',user?.id,limit],queryFn:()=>read({data:{page:limit}}),enabled:active&&!!user,refetchInterval:active?5000:false});
  const [savedThreads,setSavedThreads]=useState<NonNullable<typeof list.data>['threads']>([]);
  useEffect(()=>{if(list.data)setSavedThreads(previous=>{const combined=new Map((limit?previous:[]).map(row=>[row.key,row]));for(const row of list.data.threads)combined.set(row.key,row);return [...combined.values()].sort((a,b)=>b.time.localeCompare(a.time));});},[list.data,limit]);
  useEffect(()=>{setSavedThreads([]);setLimit(0);},[user?.id]);
  const account=accounts.data?.find(row=>row.instanceId===instance);
  const selected=savedThreads.find(row=>row.key===personalWaChatKey(instance??'',chat??'')) ?? list.data?.threads.find(row=>row.key===personalWaChatKey(instance??'',chat??''));
  const stored=useQuery({queryKey:['personal-wa-chat',user?.id,instance,chat,messagePage],queryFn:()=>read({data:{instance:instance??'',chat:chat??'',page:messagePage}}),enabled:active&&!!user&&!!instance&&!!chat,refetchInterval:active?5000:false});
  const history=useQuery({queryKey:['personal-wa-history',user?.id,instance,chat,account?.id,count],queryFn:()=>read({data:{instance:instance??'',chat:chat??'',accountId:account?.id,count}}),enabled:active&&!!user&&!!instance&&!!chat&&!!account,staleTime:30000,retry:false});
  const [olderMessages,setOlderMessages]=useState<NonNullable<typeof stored.data>['messages']>([]);
  useEffect(()=>{if(stored.data)setOlderMessages(previous=>mergePersonalWaChatMessages([...previous,...stored.data.messages]));},[stored.data]);
  const messages=mergePersonalWaChatMessages([...(history.data?.messages??[]),...olderMessages,...(stored.data?.messages??[])]).filter(row=>row.instance===instance&&row.chat===chat);
  const scroll=useRef<HTMLDivElement>(null);const nearBottom=useRef(true);
  useEffect(()=>{if(nearBottom.current&&scroll.current)scroll.current.scrollTop=scroll.current.scrollHeight;},[messages.length,messages.at(-1)?.id]);
  const open=(nextInstance:string|null,nextChat:string|null)=>setParams(current=>{const next=new URLSearchParams(current);next.set('section','leads');if(nextInstance&&nextChat){next.set('instance',nextInstance);next.set('waChat',nextChat);next.delete('chat');next.delete('lead');}else{next.delete('instance');next.delete('waChat');}return next;},{replace:true});
  useEffect(()=>{setBody('');setSendError(null);setCount(100);setMessagePage(0);setOlderMessages([]);nearBottom.current=true;},[instance,chat,user?.id]);
  async function send(){
    if(!user||!account||!chat||!body.trim()||busy)return;setBusy(true);setConfirm(false);setSendError(null);
    try{await launch({data:{workspace:user.id,accountId:account.id,batch:crypto.randomUUID(),kind:/@g\.us$/.test(chat)?'group':'contact',targets:[{id:chat,name:selected?.name??chat}],message:body.trim(),acknowledged:true,immediate:true}});setBody('');await client.invalidateQueries({queryKey:['personal-wa-chats',user.id]});await client.invalidateQueries({queryKey:['personal-wa-chat',user.id]});}
    catch{setSendError('ההודעה לא הושלמה. יש לבדוק את תוצאת השליחה בחשבון לפני ניסיון נוסף.');}
    finally{setBusy(false);}
  }
  return <section aria-label="שיחת לקוח" className={`grid min-h-0 flex-1 grid-cols-1 overflow-hidden ${paneOnly ? '' : 'lg:grid-cols-[20rem_minmax(0,1fr)]'}`} dir="rtl">
    {!paneOnly && <div className={`${chat?'hidden lg:flex':'flex'} min-h-0 flex-col overflow-hidden`}>
      <div className="flex shrink-0 items-center gap-2 p-3"><Search className="h-5 w-5 text-muted-foreground"/><Input value={search} onChange={e=>setSearch(e.target.value)} placeholder="חיפוש שיחות" aria-label="חיפוש שיחות אישיות"/></div>
      <div className="min-h-0 flex-1 overflow-y-auto">
        {list.isPending&&<Loader2 className="m-auto h-6 w-6 animate-spin"/>}
        {list.isError&&<p role="alert" className="p-3 text-destructive">לא ניתן לטעון את השיחות כרגע</p>}
        {savedThreads.filter(row=>!search||row.name.includes(search)||row.body.includes(search)).map(row=><div key={row.key} className="flex items-center gap-2 border-b border-border p-3">
          <Button variant="ghost" className="h-auto min-w-0 flex-1 justify-start gap-3 px-0 text-right" onClick={()=>open(row.instance,row.chat)}><Avatar><AvatarFallback>{row.name.slice(0,1)}</AvatarFallback></Avatar><span className="min-w-0 flex-1"><span className="block truncate font-semibold">{row.name}</span><span className="block truncate text-sm text-muted-foreground">{row.body}</span><span className="block text-xs text-muted-foreground">{new Date(row.time).toLocaleString('he-IL')}</span></span></Button>
          {row.initiated&&<Button variant="ghost" size="icon" aria-label="שליחה יזומה מהוואטסאפ האישי" title="שליחה יזומה מהוואטסאפ האישי" className="shrink-0 text-social-whatsapp" onClick={()=>setOrigin(true)}><Send className="h-4 w-4"/></Button>}
        </div>)}
        {!list.isPending&&!list.isError&&!savedThreads.length&&<p className="p-4 text-center text-muted-foreground">אין שיחות אישיות עדיין</p>}
        {list.data?.hasMore&&<Button variant="ghost" className="w-full" onClick={()=>setLimit(value=>Math.min(20,value+1))}>שיחות נוספות</Button>}
      </div>
    </div>}
    <div className={`${chat?'flex':'hidden lg:flex'} min-h-0 min-w-0 flex-col overflow-hidden border-s border-border`}>
      {chat?<><header className="flex shrink-0 items-center gap-2 border-b border-border p-3"><Button variant="ghost" size="icon" aria-label="חזרה ללקוחות" onClick={()=>open(null,null)}><ArrowRight className="h-5 w-5"/></Button><h2 className="min-w-0 flex-1 break-words font-semibold">{selected?.name??chat}</h2></header>
        <div ref={scroll} onScroll={event=>{const el=event.currentTarget;nearBottom.current=el.scrollHeight-el.scrollTop-el.clientHeight<80;}} className="min-h-0 flex-1 space-y-3 overflow-y-auto p-4">
          {history.data?.liveError&&<p role="status" className="text-sm text-muted-foreground">{history.data.liveError}</p>}
          {(count<1000||stored.data?.hasMore)&&<Button variant="ghost" className="w-full" onClick={()=>{setCount(value=>Math.min(1000,value+100));if(stored.data?.hasMore)setMessagePage(value=>Math.min(20,value+1));}}>הודעות קודמות</Button>}
          {messages.map(message=><div key={message.id} className={`flex ${message.outgoing?'justify-end':'justify-start'}`}><article className={`max-w-[88%] rounded-md p-3 ${message.outgoing?'bg-whatsapp-bubble-out':'bg-whatsapp-bubble-in'}`}>
            {message.media&&<MediaMessage media={message.media}/>}<p className="whitespace-pre-wrap break-words">{message.body||(!message.media?'הודעת מדיה':'')}</p><div className="mt-1 flex items-center justify-end gap-2 text-xs text-muted-foreground"><span>{new Date(message.time).toLocaleString('he-IL')}</span>{message.initiated&&<Button variant="ghost" size="icon" className="h-6 w-6 text-social-whatsapp" aria-label="מקור הודעה אישית יזומה" onClick={()=>setOrigin(true)}><Send className="h-3 w-3"/></Button>}</div>
          </article></div>)}
          {sendError&&<p role="alert" className="text-sm text-destructive">{sendError}</p>}
        </div>
        <ChatComposerForm onSubmit={()=>{if(body.trim()&&!busy)setConfirm(true);}}><ChatComposerField><Input value={body} onChange={e=>setBody(e.target.value)} placeholder="הודעה" aria-label="הודעה מהוואטסאפ האישי" className={chatComposerInputClass} disabled={!account||account.status!=='connected'||busy}/></ChatComposerField><ChatSendButton type="submit" variant="success" disabled={!body.trim()||!account||account.status!=='connected'||busy} pending={busy}/></ChatComposerForm>
      </>:<div className="m-auto text-muted-foreground"><MessageCircle className="h-8 w-8"/></div>}
    </div>
    <Dialog open={origin} onOpenChange={setOrigin}><DialogContent dir="rtl"><DialogHeader><DialogTitle>שליחה יזומה מהחשבון האישי</DialogTitle><DialogDescription>ההודעה נשלחה בקמפיין מהוואטסאפ האישי שלך. ההיסטוריה והתשובות נשארות בשיחה הזו וניתן להשיב מהחשבון המקורי.</DialogDescription></DialogHeader></DialogContent></Dialog>
    <Dialog open={confirm} onOpenChange={setConfirm}><DialogContent dir="rtl"><DialogHeader><DialogTitle>שליחת הודעה אישית</DialogTitle><DialogDescription>ההודעה תישלח מהחשבון האישי לשיחה הזו לפי קצב השליחה וההגבלות של החשבון. שליחה מרובה עלולה לגרום להגבלה בוואטסאפ.</DialogDescription></DialogHeader><p className="whitespace-pre-wrap break-words">{body}</p><DialogFooter><Button variant="destructive" onClick={()=>void send()} disabled={busy}>אישור ושליחה</Button></DialogFooter></DialogContent></Dialog>
  </section>;
}

/** Campaign conversations share the ordinary clients list without becoming CRM lead identities. */
export function PersonalWhatsAppThreads({ active, search, onSelect }: { active: boolean; search: string; onSelect: () => void }) {
  const { user } = useAuth();
  const read = useServerFn(getPersonalWaChats);
  const [, setParams] = useSearchParams();
  const [page, setPage] = useState(0);
  const [origin, setOrigin] = useState(false);
  const list = useQuery({ queryKey: ['personal-wa-chats', user?.id, page], queryFn: () => read({ data: { page } }), enabled: active && !!user, refetchInterval: active ? 10000 : false });
  const [threads, setThreads] = useState<NonNullable<typeof list.data>['threads']>([]);
  useEffect(() => { if (list.data) setThreads(previous => {
    const merged = new Map((page ? previous : []).map(row => [row.key, row]));
    for (const row of list.data.threads) merged.set(row.key, row);
    return [...merged.values()].sort((a, b) => b.time.localeCompare(a.time));
  }); }, [list.data, page]);
  useEffect(() => { setThreads([]); setPage(0); }, [user?.id]);
  return <>
    {threads.filter(row => !search || row.name.includes(search) || row.body.includes(search)).map(row => <div key={row.key} data-chat-preview className="flex items-center gap-2 border-b border-border px-3 py-3">
      <Button variant="ghost" className="h-auto min-w-0 flex-1 justify-start gap-3 px-0 text-right font-normal" onClick={() => {
        onSelect();
        setParams(current => { const next = new URLSearchParams(current); next.set('section', 'leads'); next.set('instance', row.instance); next.set('waChat', row.chat); next.delete('chat'); next.delete('lead'); return next; }, { replace: true });
      }}><Avatar><AvatarFallback>{row.name.slice(0, 1)}</AvatarFallback></Avatar><span className="min-w-0 flex-1"><span className="block truncate font-semibold">{row.name}</span><span className="block truncate text-sm text-muted-foreground">{row.body}</span><span className="block text-xs text-muted-foreground">{new Date(row.time).toLocaleString('he-IL')}</span></span></Button>
      <Button variant="ghost" size="icon" className="shrink-0 text-social-whatsapp" aria-label="שליחה יזומה מהוואטסאפ האישי" onClick={() => setOrigin(true)}><Send className="h-4 w-4" /></Button>
    </div>)}
    {list.data?.hasMore && <Button variant="ghost" className="w-full" onClick={() => setPage(value => Math.min(20, value + 1))}>שיחות נוספות</Button>}
    <Dialog open={origin} onOpenChange={setOrigin}><DialogContent dir="rtl"><DialogHeader><DialogTitle>שליחה יזומה מהחשבון האישי</DialogTitle><DialogDescription>השיחה התחילה בהודעה שנשלחה מהמערכת דרך חשבון הוואטסאפ האישי שלך. התשובות וההתערבות נשארות באותה שיחה.</DialogDescription></DialogHeader></DialogContent></Dialog>
  </>;
}
