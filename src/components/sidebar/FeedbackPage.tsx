import { useEffect, useState } from 'react';
import { useInfiniteQuery, useQuery, useQueryClient } from '@tanstack/react-query';
import { useServerFn } from '@tanstack/react-start';
import { ChevronDown, Paperclip } from 'lucide-react';
import { AppFeedback } from './AppFeedback';
import { listAppFeedback } from '@/lib/appFeedback.functions';
import { Button } from '@/components/ui/button';
import { useAuth } from '@/hooks/useAuth';
import { useSearchParams } from '@/lib/router-compat';

export function FeedbackPage() {
  const {user}=useAuth(); const [params]=useSearchParams();
  const focus=params.get('feedback');
  const validFocus=focus&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(focus)?focus:null;
  const [expanded,setExpanded]=useState<string|null>(validFocus);
  useEffect(()=>setExpanded(validFocus),[validFocus]);
  const qc=useQueryClient(); const read=useServerFn(listAppFeedback);
  const history=useInfiniteQuery({queryKey:['feedback-history',user?.id],initialPageParam:0,queryFn:({pageParam})=>read({data:{page:pageParam}}),getNextPageParam:(last,all)=>last.length===20?all.length:undefined,enabled:!!user,staleTime:30000});
  const targeted=useQuery({queryKey:['feedback-detail',user?.id,validFocus],queryFn:()=>read({data:{page:0,...(validFocus?{id:validFocus}:{})}}),enabled:!!user&&!!validFocus});
  const all=history.data?.pages.flat()??[];
  const rows=[...(targeted.data??[]),...all.filter(row=>!targeted.data?.some(item=>item.id===row.id))];
  return <main dir="rtl" className="mx-auto w-full max-w-3xl space-y-8 px-5 py-6">
    <header><h1 className="text-2xl font-bold">פידבק</h1></header>
    <AppFeedback key={user?.id??'guest'} onSent={()=>{void qc.invalidateQueries({queryKey:['feedback-history',user?.id]});}}/>
    {user&&<section className="space-y-3" aria-label="היסטוריית פידבקים"><h2 className="text-lg font-semibold">פידבקים שנשלחו</h2>
      {history.isPending&&<p role="status">טעינת הפידבקים</p>}
      {(history.isError||targeted.isError)&&<p role="alert" className="text-destructive">לא ניתן לטעון את הפידבקים כרגע</p>}
      {!history.isPending&&!history.isError&&!rows.length&&<p className="text-muted-foreground">עדיין לא נשלחו פידבקים</p>}
      {rows.map(row=><article key={row.id} className="overflow-hidden rounded-md border border-border">
        <Button variant="ghost" className="h-auto w-full justify-between gap-3 whitespace-normal px-4 py-3 text-right" aria-expanded={expanded===row.id} onClick={()=>setExpanded(previous=>previous===row.id?null:row.id)}><span className="min-w-0 break-words font-medium">{row.topic}</span><span className="ms-auto shrink-0 text-xs text-muted-foreground">{new Date(row.created_at).toLocaleDateString('he-IL')}</span><ChevronDown className={`h-4 w-4 shrink-0 transition-transform ${expanded===row.id?'rotate-180':''}`}/></Button>
        {expanded===row.id&&<div className="space-y-3 px-4 pb-4"><p className="text-sm text-muted-foreground">{row.sender_name}</p><p className="whitespace-pre-wrap break-words">{row.content}</p>{row.attachments.map(file=><div key={file.path} className="flex items-center gap-2 text-sm"><Paperclip className="h-4 w-4 shrink-0"/>{file.url?<a href={file.url} target="_blank" rel="noopener noreferrer" className="break-words text-primary underline">{file.name}</a>:<span className="break-words">{file.name} · הקובץ אינו זמין כרגע</span>}</div>)}</div>}
      </article>)}
      {history.hasNextPage&&<Button variant="outline" disabled={history.isFetchingNextPage} onClick={()=>void history.fetchNextPage()}>{history.isFetchingNextPage?'טעינת פידבקים':'פידבקים נוספים'}</Button>}
    </section>}
  </main>;
}