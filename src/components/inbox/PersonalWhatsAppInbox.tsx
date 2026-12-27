import { Fragment, useCallback, useEffect, useRef, useState } from 'react';
import { ChatSearchBar } from './ChatSearchBar';
import { ChatMediaGallery } from './ChatMediaGallery';
import { RitaModeMenuSection } from './RitaModeMenuSection';
import { PersonalWaChatBubbles } from './PersonalWaChatBubbles';
import { CampaignReplyDrafts } from './CampaignReplyDrafts';
import { useServerFn } from '@tanstack/react-start';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useAuth } from '@/hooks/useAuth';
import { useNavigate, useSearchParams } from '@/lib/router-compat';
import { getPersonalWaChats } from '@/lib/personalWaChats.functions';
import { mergePersonalWaChatMessages, personalWaChatKey } from '@/lib/personalWaChats';
import { getPersonalWaAccounts } from '@/lib/personalWhatsAppAccounts.functions';
import { deletePersonalWaGroup, getPersonalWaContactDetails, getPersonalWaGroupDetails, launchPersonalWaCampaign } from '@/lib/personalWhatsAppCampaign.functions';
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '@/components/ui/alert-dialog';
import { getPersonalWaProfile } from '@/lib/personalWhatsAppSetup.functions';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { RitaAutomationIcon } from '@/components/RitaAutomationIcon';
import { ChatComposerForm, ChatComposerField } from '@/components/chat/ChatComposer';
import { MessageCircle, Send, Loader2, Search, Images, UserRound, Phone, Copy, X } from 'lucide-react';
import { Paperclip } from 'lucide-react';
import { PersonalWaChatActions } from './PersonalWaChatActions';
import { ChatMessageInput } from '@/components/chat/ChatMessageInput';
import { ChatAudioButton } from '@/components/chat/ChatAudioButton';
import { ChatHeaderActions } from './ChatHeaderActions';
import { chatPreviewTime } from '@/lib/chatPreviewTime';
import { supabase } from '@/integrations/supabase/client';
import { waMediaSchema, type WaCampaignMedia } from '@/lib/whatsappCampaignOptions';
import { toast } from 'sonner';
import { usePlatformSettings } from '@/hooks/usePlatformSettings';
import { resolveRitaMode, workspaceRitaMode, RITA_MODE_LABEL, RITA_MODE_HINT } from '@/lib/ritaMode';
import { ritaIdentityFor } from '@/lib/ritaIdentity';
import { LeadRitaModeBadge } from './LeadRitaModeBadge';

/** A send failure in words the broker understands, instead of a generic line. */
function personalSendError(error: unknown): string {
  const text = error instanceof Error ? error.message : String(error ?? '');
  const hebrew = text.match(/[\u0590-\u05FF][^"\]\[{}]*/);
  if (/disconnected|not connected|מחובר/i.test(text)) return 'הוואטסאפ האישי אינו מחובר כרגע. יש לחבר אותו מחדש בהגדרות ולנסות שוב.';
  if (/limit|cap|מכסה|יומי/i.test(text)) return 'הגעת למכסת השליחות היומית מהוואטסאפ האישי. אפשר לנסות שוב מחר.';
  if (/invalid_file|storage|upload/i.test(text)) return 'הקובץ לא עלה. יש לנסות קובץ אחר.';
  if (hebrew) return hebrew[0].trim();
  return 'ההודעה לא נשלחה. יש לבדוק שהוואטסאפ האישי מחובר ולנסות שוב.';
}

export function PersonalWhatsAppInbox({ active, paneOnly = false }: { active: boolean; paneOnly?: boolean }) {
  const {user}=useAuth();const [params,setParams]=useSearchParams();const client=useQueryClient();
  const read=useServerFn(getPersonalWaChats);const readAccounts=useServerFn(getPersonalWaAccounts);const launch=useServerFn(launchPersonalWaCampaign);
  const [limit,setLimit]=useState(0);const [count,setCount]=useState(300);const [messagePage,setMessagePage]=useState(0);const [search,setSearch]=useState('');const [body,setBody]=useState('');const [busy,setBusy]=useState(false);const [confirm,setConfirm]=useState(false);const [origin,setOrigin]=useState(false);const [sendError,setSendError]=useState<string|null>(null);
  const [file, setFile] = useState<File | null>(null);
  const attachmentInput = useRef<HTMLInputElement>(null);
  const instance=params.get('instance');const chat=params.get('waChat');
  // A group that refuses posts (admins only, blocked) can be deleted from the whole system: lists, queues and scheduled sends.
  const [deleteGroupAsk,setDeleteGroupAsk]=useState<string|null>(null);const [deletingGroup,setDeletingGroup]=useState(false);
  const deleteGroupFn=useServerFn(deletePersonalWaGroup);
  const accounts=useQuery({queryKey:['personal-wa-accounts',user?.id],queryFn:()=>readAccounts(),enabled:active&&!!user,staleTime:30000});
  const list=useQuery({queryKey:['personal-wa-chats',user?.id,limit],queryFn:()=>read({data:{page:limit}}),enabled:active&&!!user,refetchInterval:active?5000:false});
  const [savedThreads,setSavedThreads]=useState<NonNullable<typeof list.data>['threads']>([]);
  useEffect(()=>{if(list.data)setSavedThreads(previous=>{const combined=new Map((limit?previous:[]).map(row=>[row.key,row]));for(const row of list.data.threads)combined.set(row.key,row);return [...combined.values()].sort((a,b)=>b.time.localeCompare(a.time));});},[list.data,limit]);
  useEffect(()=>{setSavedThreads([]);setLimit(0);},[user?.id]);
  const account=accounts.data?.find(row=>row.instanceId===instance);
  const selected=savedThreads.find(row=>row.key===personalWaChatKey(instance??'',chat??'')) ?? list.data?.threads.find(row=>row.key===personalWaChatKey(instance??'',chat??''));
  const stored=useQuery({queryKey:['personal-wa-chat',user?.id,instance,chat,messagePage],queryFn:()=>read({data:{instance:instance??'',chat:chat??'',page:messagePage}}),enabled:active&&!!user&&!!instance&&!!chat,refetchInterval:active?5000:false});
  const history=useQuery({queryKey:['personal-wa-history',user?.id,instance,chat,account?.id,count],queryFn:()=>read({data:{instance:instance??'',chat:chat??'',accountId:account?.id,count}}),enabled:active&&!!user&&!!instance&&!!chat&&!!account,staleTime:10000,refetchInterval:active?15000:false,retry:false});
  const [olderMessages,setOlderMessages]=useState<NonNullable<typeof stored.data>['messages']>([]);
  useEffect(()=>{if(stored.data)setOlderMessages(previous=>mergePersonalWaChatMessages([...previous,...stored.data.messages]));},[stored.data]);
  const messages=mergePersonalWaChatMessages([...(history.data?.messages??[]),...olderMessages,...(stored.data?.messages??[])]).filter(row=>row.instance===instance&&row.chat===chat);
  // Photos beside the bubbles: mine from the connected account, theirs from WhatsApp.
  const readProfile=useServerFn(getPersonalWaProfile);const readContact=useServerFn(getPersonalWaContactDetails);const readGroup=useServerFn(getPersonalWaGroupDetails);const navigate=useNavigate();
  const ownPhoto=useQuery({queryKey:['personal-wa-own-photo',user?.id,account?.id],enabled:active&&!!user&&!!account,staleTime:3600000,retry:false,queryFn:async()=>(await readProfile({data:{workspace:user!.id,accountId:account!.id}})).avatarUrl??null});
  const contactPhoto=useQuery({queryKey:['personal-wa-chat-photo',user?.id,account?.id,chat],enabled:active&&!!user&&!!account&&!!chat,staleTime:3600000,retry:false,queryFn:async()=>{const ids=[chat!];const rows=/@g\.us$/.test(chat!)?await readGroup({data:{workspace:user!.id,ids,accountId:account!.id}}):/@c\.us$/.test(chat!)?await readContact({data:{workspace:user!.id,ids,accountId:account!.id}}):[];return rows[0]?.photo??null;}});
  const chatPhone=chat&&/^972\d{8,9}@c\.us$/.test(chat)?chat.split('@')[0]!:null;
  const sendable=!!chat&&(/^972\d{8,9}@c\.us$/.test(chat)||/^[\d-]+@g\.us$/.test(chat));
  const chatLead=useQuery({queryKey:['personal-wa-chat-lead',user?.id,chatPhone],enabled:active&&!!user&&!!chatPhone,staleTime:60000,queryFn:async()=>{const local=`0${chatPhone!.slice(3)}`;const {data}=await supabase.from('leads').select('id, rita_mode, ai_autopilot').eq('workspace_owner_id',user!.id).in('phone_number',[chatPhone!,local,`+${chatPhone}`]).limit(1).maybeSingle();return data as {id:string;rita_mode:string|null;ai_autopilot:boolean|null}|null;}});
  const {settings:ritaSettings}=usePlatformSettings();
  // How this conversation continues: the client card's choice, else the workspace setting. Every send from here carries it.
  const chatRitaMode=resolveRitaMode(chatLead.data?.rita_mode,chatLead.data?.ai_autopilot,workspaceRitaMode(ritaSettings));
  const chatFollowup={mode:chatRitaMode,identity:ritaIdentityFor(ritaSettings.extra,chatLead.data?[`lead:${chatLead.data.id}`]:[])} as const;
  /** The contact's photo opens their CRM card. */
  async function openLeadCard(){
    if(!user||!chat||!/@c\.us$/.test(chat)){toast.info('לקבוצה אין כרטיס לקוח');return;}
    const intl=chat.split('@')[0]!;const local=`0${intl.slice(3)}`;
    const {data}=await supabase.from('leads').select('id').eq('workspace_owner_id',user.id).in('phone_number',[intl,local,`+${intl}`]).limit(1).maybeSingle();
    if(data?.id)navigate(`/lead-crm/${data.id}`,{state:{crmReturnTo:window.location.pathname+window.location.search}});else toast.info('למספר הזה עדיין אין כרטיס לקוח');
  }
  const scroll=useRef<HTMLDivElement>(null);const nearBottom=useRef(true);
  const [searchOpen,setSearchOpen]=useState(false);const [mediaOpen,setMediaOpen]=useState(false);const searchScope=useCallback(()=>scroll.current,[]);
  const target=params.get('message');const reachedTarget=useRef<string|null>(null);
  useEffect(()=>{if(target&&reachedTarget.current!==target)return;if(nearBottom.current&&scroll.current)scroll.current.scrollTop=scroll.current.scrollHeight;},[messages.length,messages.at(-1)?.id,target]);
  // A campaign card link opens the chat scrolled to its message, highlighted briefly.
  useEffect(()=>{if(!target||reachedTarget.current===target)return;const el=scroll.current?.querySelector(`[data-message-id="${CSS.escape(target)}"]`);if(!el)return;reachedTarget.current=target;nearBottom.current=false;el.scrollIntoView({block:'center'});el.classList.add('ring-2','ring-primary','rounded-md');const timer=setTimeout(()=>el.classList.remove('ring-2','ring-primary'),2500);return()=>clearTimeout(timer);},[target,messages.length]);
  const open=(nextInstance:string|null,nextChat:string|null)=>setParams(current=>{const next=new URLSearchParams(current);next.set('section','leads');if(nextInstance&&nextChat){next.set('instance',nextInstance);next.set('waChat',nextChat);next.delete('chat');next.delete('lead');}else{next.delete('instance');next.delete('waChat');}return next;},{replace:true});
  useEffect(()=>{setBody('');setFile(null);setConfirm(false);setSendError(null);setCount(300);setMessagePage(0);setSearchOpen(false);setMediaOpen(false);setOrigin(false);setOlderMessages([]);nearBottom.current=true;},[instance,chat,user?.id]);
  async function send(){
    if(!user||!account||!chat||(!body.trim()&&!file)||busy)return;setBusy(true);setConfirm(false);setSendError(null);
    try{
      let media: WaCampaignMedia | undefined;
      if (file) {
        const extension = file.name.split('.').pop()?.toLowerCase();
        if (!extension || !/^[a-z0-9]{1,8}$/.test(extension)) throw new Error('invalid_file');
        const path = `${user.id}/${crypto.randomUUID()}.${extension}`;
        media = waMediaSchema.parse({ path, name: file.name.slice(0, 200), mime: file.type, size: file.size });
        const { error } = await supabase.storage.from('personal-wa-media').upload(path, file, { contentType: file.type, upsert: false });
        if (error) throw error;
      }
      const outcome=await launch({data:{workspace:user.id,...(account.secondary?{accountId:account.id}:{}),batch:crypto.randomUUID(),kind:/@g\.us$/.test(chat)?'group':'contact',targets:[{id:chat,name:selected?.name??chat}],message:body.trim(),acknowledged:true,immediate:true,...(/@c\.us$/.test(chat)?{followup:chatFollowup}:{}),...(media ? {media} : {})}});if(!outcome.accepted&&!outcome.pending)throw new Error('השליחה לא התקבלה בחשבון הוואטסאפ. יש לבדוק שהחשבון מחובר ולנסות שוב.');setBody('');setFile(null);await client.invalidateQueries({queryKey:['personal-wa-chats',user.id]});await client.invalidateQueries({queryKey:['personal-wa-chat',user.id]});}
    catch(error){setSendError(personalSendError(error));}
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
          {row.initiated&&<Button variant="ghost" size="icon" aria-label="שליחה יזומה מהוואטסאפ שלי" title="שליחה יזומה מהוואטסאפ שלי" className="shrink-0 text-social-whatsapp" onClick={()=>setOrigin(true)}><Send className="h-4 w-4"/></Button>}
        </div>)}
        {!list.isPending&&!list.isError&&!savedThreads.length&&<p className="p-4 text-center text-muted-foreground">אין שיחות אישיות עדיין</p>}
        {list.data?.hasMore&&<Button variant="ghost" className="w-full" onClick={()=>setLimit(value=>Math.min(20,value+1))}>שיחות נוספות</Button>}
      </div>
    </div>}
    <div className={`${chat?'flex':'hidden lg:flex'} min-h-0 min-w-0 flex-col overflow-hidden border-s border-border`}>
      {chat?<><header data-chat-header className="flex min-h-16 shrink-0 items-center gap-2 border-b border-border px-3 py-2"><button type="button" onClick={()=>void openLeadCard()} className="flex min-w-0 flex-1 items-center gap-2 rounded-md text-start focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-primary/40" aria-label={`פתיחת כרטיס הלקוח ${selected?.name??''}`} title="פתיחת כרטיס הלקוח"><Avatar className="h-10 w-10 shrink-0">{contactPhoto.data&&<AvatarImage src={contactPhoto.data} alt="" className="object-cover"/>}<AvatarFallback>{(selected?.name ?? chat).slice(0,1)}</AvatarFallback></Avatar><h2 data-chat-title className="min-w-0 flex-1 break-words font-semibold">{selected?.name??chat}</h2></button>{chatLead.data?<LeadRitaModeBadge leadId={chatLead.data.id} leadMode={chatLead.data.rita_mode} leadAutopilot={chatLead.data.ai_autopilot}/>:chatPhone?<span className={`inline-flex shrink-0 items-center gap-1.5 text-xs font-semibold ${chatRitaMode==='autopilot'?'text-green-600':chatRitaMode==='semi'?'text-orange-500':'text-muted-foreground'}`} title={`${RITA_MODE_HINT[chatRitaMode]}. לפי הגדרת המשרד, אין עדיין כרטיס לקוח`}>{chatRitaMode!=='off'&&<RitaAutomationIcon mode={chatRitaMode}/>}{chatRitaMode==='off'?'התראה בלבד':`מענה ${RITA_MODE_LABEL[chatRitaMode]}`}</span>:null}<ChatHeaderActions>
          <Button variant="ghost" onClick={()=>{setMediaOpen(false);setSearchOpen(true);}}><Search className="h-5 w-5"/>חיפוש בשיחה</Button>
          <Button variant="ghost" onClick={()=>{setSearchOpen(false);setMediaOpen(true);}}><Images className="h-5 w-5"/>מדיה</Button>
          {chatPhone&&<Button variant="ghost" onClick={()=>void openLeadCard()}><UserRound className="h-5 w-5"/>כרטיס הלקוח</Button>}
          {chatPhone&&<a href={`tel:+${chatPhone}`} className="text-foreground"><Phone className="h-5 w-5"/>חיוג ללקוח</a>}
          {chatLead.data&&<RitaModeMenuSection key={chatLead.data.id} leadId={chatLead.data.id} mode={chatRitaMode}/>}
          {messages.some(row=>row.initiated)&&<Button variant="ghost" onClick={()=>setOrigin(true)}><Send className="h-5 w-5 text-social-whatsapp"/>פרטי שליחה יזומה</Button>}
          <Button variant="ghost" disabled={!selected?.body} onClick={()=>void navigator.clipboard.writeText(selected?.body??'').then(()=>toast.success('ההודעה הועתקה')).catch(()=>toast.error('לא ניתן להעתיק את ההודעה'))}><Copy className="h-5 w-5"/>העתקת ההודעה האחרונה</Button>
        </ChatHeaderActions></header>
        <AlertDialog open={!!deleteGroupAsk} onOpenChange={value=>{if(!value&&!deletingGroup)setDeleteGroupAsk(null);}}>
          <AlertDialogContent dir="rtl">
            <AlertDialogHeader><AlertDialogTitle>למחוק את הקבוצה מכל המערכת?</AlertDialogTitle><AlertDialogDescription>הקבוצה תוסר מכל הרשימות, מהניטור ומכל השליחות הממתינות והמתוזמנות, ולא יישלח אליה דבר.</AlertDialogDescription></AlertDialogHeader>
            <AlertDialogFooter><AlertDialogCancel disabled={deletingGroup}>ביטול</AlertDialogCancel><AlertDialogAction disabled={deletingGroup} className="bg-destructive text-destructive-foreground hover:bg-destructive/90" onClick={async event=>{event.preventDefault();if(!user||!deleteGroupAsk)return;setDeletingGroup(true);try{const result=await deleteGroupFn({data:{workspace:user.id,...(account?.secondary?{accountId:account.id}:{}),chat:deleteGroupAsk,reason:'group_admin_only'}});toast.success(result.cancelled?`הקבוצה נמחקה ו־${result.cancelled} שליחות ממתינות בוטלו`:'הקבוצה נמחקה מכל המערכת');setDeleteGroupAsk(null);open(null,null);void client.invalidateQueries();}catch(error){toast.error(error instanceof Error?error.message:'מחיקת הקבוצה נכשלה');}finally{setDeletingGroup(false);}}}>{deletingGroup?<Loader2 className="h-4 w-4 animate-spin"/>:'מחיקה'}</AlertDialogAction></AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
        {searchOpen&&<ChatSearchBar scope={searchScope} version={messages.length} onClose={()=>setSearchOpen(false)}/>}
        {origin&&<div role="note" className="mx-3 mt-2 flex shrink-0 items-start gap-2 rounded-lg border border-social-whatsapp/30 bg-social-whatsapp/5 p-3 text-sm"><Send className="mt-0.5 h-4 w-4 shrink-0 text-social-whatsapp"/><div className="min-w-0 flex-1"><p className="font-semibold">שליחה יזומה מהחשבון האישי</p><p className="text-muted-foreground">ההודעה נשלחה בקמפיין מהוואטסאפ האישי. ההיסטוריה והתשובות נשארות בשיחה הזו וניתן להשיב מהחשבון המקורי.</p></div><Button type="button" variant="ghost" size="icon" className="h-8 w-8 shrink-0" aria-label="סגירה" onClick={()=>setOrigin(false)}><X className="h-4 w-4"/></Button></div>}
        {mediaOpen&&<ChatMediaGallery onClose={()=>setMediaOpen(false)} onJump={id=>{setMediaOpen(false);requestAnimationFrame(()=>scroll.current?.querySelector(`[data-message-id="${CSS.escape(id)}"]`)?.scrollIntoView({block:'center'}));}} items={messages.flatMap(row=>row.media?[{id:row.id,media:row.media,time:row.time,outgoing:row.outgoing}]:[])}/>}
        <div ref={scroll} onScroll={event=>{const el=event.currentTarget;nearBottom.current=el.scrollHeight-el.scrollTop-el.clientHeight<80;}} className={`${mediaOpen?'hidden':''} min-h-0 flex-1 space-y-3 overflow-y-auto p-4`}>
          {history.data?.liveError&&<p role="status" className="text-sm text-muted-foreground">{history.data.liveError}</p>}
          {(count<1000||stored.data?.hasMore)&&<Button variant="ghost" className="w-full" onClick={()=>{setCount(value=>Math.min(1000,value+100));if(stored.data?.hasMore)setMessagePage(value=>Math.min(20,value+1));}}>טעינת הודעות ישנות יותר</Button>}
          <PersonalWaChatBubbles messages={messages} me={{name:'אני',photo:ownPhoto.data??null}} contact={{name:selected?.name??chat,photo:contactPhoto.data??null}} onContact={()=>void openLeadCard()} onOrigin={()=>setOrigin(true)} onDeleteGroup={group=>setDeleteGroupAsk(group)}/>
          {instance&&/^972\d{8,9}@c\.us$/.test(chat)&&<CampaignReplyDrafts instance={instance} chat={chat}/>}
          {sendError&&<p role="alert" className="text-sm text-destructive">{sendError}</p>}
          {!sendable&&<p role="status" className="text-sm text-muted-foreground">לשיחה הזו אין מספר טלפון ישראלי (למשל ערוץ או חשבון עסקי), ולכן אפשר להשיב לה רק מהטלפון עצמו.</p>}
        </div>
        {file && <div className="flex items-center justify-between gap-2 px-3 text-sm"><span className="flex min-w-0 items-center gap-2">{busy && <span role="status" aria-label="מעלה קובץ" className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-border bg-muted"><Loader2 className="h-4 w-4 animate-spin text-muted-foreground" aria-hidden /></span>}<span className="truncate">{file.name}</span></span><Button variant="ghost" size="sm" disabled={busy} onClick={() => setFile(null)}>הסר קובץ</Button></div>}
        {confirm&&<div role="group" aria-label="אישור שליחה" className="mx-3 mb-2 space-y-2 rounded-xl border border-success/40 bg-success/5 p-3 text-sm"><p className="font-semibold">לשלוח עכשיו אל {selected?.name ?? chat}?</p>{chatPhone&&<p className="text-muted-foreground">המשך השיחה: {RITA_MODE_LABEL[chatRitaMode]}{chatRitaMode==='off'?'':chatFollowup.identity==='rita'?' בשם ריטה':' בשמי'}</p>}{body.trim()&&<p className="max-h-32 overflow-y-auto whitespace-pre-wrap break-words rounded-lg bg-background p-2">{body}</p>}{file&&<p className="break-words">{file.name}</p>}<div className="flex justify-end gap-2"><Button type="button" variant="outline" size="sm" onClick={()=>setConfirm(false)}>ביטול</Button><Button type="button" size="sm" className="bg-success text-white hover:bg-success/90" onClick={()=>void send()} disabled={busy}>אישור ושליחה</Button></div></div>}
        <ChatComposerForm onSubmit={()=>{if((body.trim()||file)&&!busy)setConfirm(true);}}>
          <input ref={attachmentInput} type="file" className="hidden" onChange={event => { const next = event.target.files?.[0]; if (next) { const result = waMediaSchema.safeParse({ path: `${user?.id}/${crypto.randomUUID()}.${next.name.split('.').pop()?.toLowerCase()}`, name: next.name.slice(0,200), mime: next.type, size: next.size }); if (result.success) setFile(next); else toast.error('סוג הקובץ או גודלו אינם נתמכים'); } event.target.value = ''; }} />
          <ChatComposerField><ChatMessageInput key={`${instance}:${chat}`} value={body} onChange={e=>setBody(e.target.value)} onText={text => setBody(current => current ? `${current} ${text}` : text)} placeholder={selected?.name ? `הקלד הודעה ל${selected.name}` : 'הקלד הודעה...'} aria-label="תוכן ההודעה" disabled={!account||account.status!=='connected'||busy||!sendable}/><Button type="button" variant="ghost" size="icon" className="h-10 w-10 shrink-0 text-muted-foreground" aria-label="צירוף קובץ" title="צירוף קובץ" disabled={busy} onClick={() => attachmentInput.current?.click()}><Paperclip className="h-5 w-5 text-[#54656f]/55" /></Button></ChatComposerField><ChatAudioButton key={`${instance}:${chat}`} hasContent={!!body.trim()||!!file} disabled={!account||account.status!=='connected'} pending={busy} onRecorded={setFile} onSend={() => setConfirm(true)} />
        </ChatComposerForm>
      </>:<div className="m-auto text-muted-foreground"><MessageCircle className="h-8 w-8"/></div>}
    </div>
  </section>;
}

/** Campaign conversations share the ordinary clients list without becoming CRM lead identities. */
export function PersonalWhatsAppThreads({ active, search, onSelect }: { active: boolean; search: string; onSelect: () => void }) {
  const { user } = useAuth();
  const read = useServerFn(getPersonalWaChats);
  const [, setParams] = useSearchParams();
  const [page, setPage] = useState(0);
  const [origin, setOrigin] = useState<string | null>(null);
  const list = useQuery({ queryKey: ['personal-wa-chats', user?.id, page], queryFn: () => read({ data: { page } }), enabled: active && !!user, refetchInterval: active ? 10000 : false });
  const [threads, setThreads] = useState<NonNullable<typeof list.data>['threads']>([]);
  useEffect(() => { if (list.data) setThreads(previous => {
    const merged = new Map((page ? previous : []).map(row => [row.key, row]));
    for (const row of list.data.threads) merged.set(row.key, row);
    return [...merged.values()].sort((a, b) => b.time.localeCompare(a.time));
  }); }, [list.data, page]);
  useEffect(() => { setThreads([]); setPage(0); }, [user?.id]);
  return <>
    {threads.filter(row => !search || row.name.includes(search) || row.body.includes(search)).map(row => <Fragment key={row.key}><div data-chat-preview className="relative flex items-start gap-2 border-b border-border/30 py-3 pl-14 pr-3">
      <Button variant="ghost" className="h-auto min-w-0 flex-1 justify-start gap-3 px-0 text-right font-normal" onClick={() => {
        onSelect();
        setParams(current => { const next = new URLSearchParams(current); next.set('section', 'leads'); next.set('instance', row.instance); next.set('waChat', row.chat); next.delete('chat'); next.delete('lead'); next.delete('community'); next.delete('group'); return next; }, { replace: true });
      }}><Avatar className="h-10 w-10 shrink-0"><AvatarFallback>{row.name.slice(0, 1)}</AvatarFallback></Avatar><span className="min-w-0 flex-1"><span className="flex items-center justify-between gap-2"><span data-chat-title className="min-w-0 truncate">{row.name}</span><span data-chat-timestamp className="shrink-0 whitespace-nowrap text-[10px] text-muted-foreground">{chatPreviewTime(row.time)}</span></span><span data-chat-preview-text className="mt-0.5 flex items-start gap-1 text-sm text-muted-foreground"><Send className="mt-1 h-3 w-3 shrink-0 text-social-whatsapp" aria-label="נשלח בקמפיין וואטסאפ" /><span className="line-clamp-2 min-w-0 break-all whitespace-pre-wrap text-right">{row.body}</span></span></span></Button>
      <div className="absolute left-1 top-1"><ChatHeaderActions label="פעולות כרטיס"><PersonalWaChatActions body={row.body} onOrigin={() => setOrigin(current => current === row.key ? null : row.key)} onOpen={() => { onSelect(); setParams(current => { const next = new URLSearchParams(current); for (const key of ['chat','lead','community','group']) next.delete(key); next.set('section','leads'); next.set('instance',row.instance); next.set('waChat',row.chat); return next; }, {replace:true}); }} /></ChatHeaderActions></div>
    </div>
      {origin === row.key && <div role="note" className="mx-3 my-2 flex items-start gap-2 rounded-lg border border-social-whatsapp/30 bg-social-whatsapp/5 p-3 text-sm"><Send className="mt-0.5 h-4 w-4 shrink-0 text-social-whatsapp"/><p className="min-w-0 flex-1 text-muted-foreground"><span className="font-semibold text-foreground">שליחה יזומה מהחשבון האישי. </span>השיחה התחילה בהודעה שנשלחה מהמערכת דרך הוואטסאפ האישי שלך, והתשובות נשארות באותה שיחה.</p><Button type="button" variant="ghost" size="icon" className="h-7 w-7 shrink-0" aria-label="סגירה" onClick={() => setOrigin(null)}><X className="h-4 w-4"/></Button></div>}
    </Fragment>)}
    {list.data?.hasMore && <Button variant="ghost" className="w-full" onClick={() => setPage(value => Math.min(20, value + 1))}>שיחות נוספות</Button>}
  </>;
}
