import { useState } from 'react';
import type { Database } from '@/integrations/supabase/types';
import { useServerFn } from '@tanstack/react-start';
import { saveMonitorRule } from '@/lib/fbMonitor.functions';
import { MONITOR_INTENTS } from '@/lib/fbMonitorPolicy';
import { Dialog,DialogContent,DialogHeader,DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Checkbox } from '@/components/ui/checkbox';
import { Select,SelectContent,SelectItem,SelectTrigger,SelectValue } from '@/components/ui/select';
import { toast } from 'sonner';
type Rule=Database['public']['Tables']['fb_monitor_rules']['Row'];
export function FbMonitorRuleEditor({workspace,rule,groups,pages,onClose,onSaved}:{workspace:string;rule:Rule|null;groups:{group_id:string;group_name:string|null}[];pages:{page_id:string;page_name:string|null}[];onClose:()=>void;onSaved:()=>void}){
 const save=useServerFn(saveMonitorRule);const [busy,setBusy]=useState(false);
 const [name,setName]=useState(rule?.name??'');const [keywords,setKeywords]=useState(rule?.keywords.join(', ')??'');const [exclude,setExclude]=useState(rule?.exclude_keywords.join(', ')??'');const [cities,setCities]=useState(rule?.cities.join(', ')??'');
 const [intent,setIntent]=useState(rule?.intent??'any');const [scope,setScope]=useState(rule?.scan_scope??'groups');const [selectedOnly,setSelectedOnly]=useState(rule?.group_scope==='replace');const [groupIds,setGroupIds]=useState(rule?.extra_group_ids??[]);const [pageIds,setPageIds]=useState(rule?.page_ids??[]);
 const [min,setMin]=useState(rule?.budget_min?.toString()??'');const [max,setMax]=useState(rule?.budget_max?.toString()??'');
 const split=(s:string)=>s.split(/[,\n]/).map(x=>x.trim()).filter(Boolean);
 const submit=async()=>{setBusy(true);try{await save({data:{workspace,...(rule?{id:rule.id}:{}),rule:{name,keywords:split(keywords),exclude_keywords:split(exclude),cities:split(cities),intent:intent as 'any'|'buy'|'rent'|'sell_private'|'recommendation',scan_scope:scope as 'groups'|'page'|'both',group_scope:selectedOnly?'replace':'connected',extra_group_ids:groupIds,page_ids:pageIds,deal_type:'any',budget_min:min?Number(min):null,budget_max:max?Number(max):null}}});toast.success('החיפוש נשמר');onSaved();onClose();}catch(e){toast.error(e instanceof Error?e.message:'שמירה נכשלה');}finally{setBusy(false);}};
 const toggle=(ids:string[],id:string,on:boolean)=>on?[...new Set([...ids,id])]:ids.filter(x=>x!==id);
 return <Dialog open onOpenChange={open=>{if(!open)onClose();}}><DialogContent dir="rtl" className="max-w-xl max-h-[85dvh] overflow-y-auto"><DialogHeader><DialogTitle>{rule?'עריכת חיפוש':'חיפוש חדש'}</DialogTitle></DialogHeader>
 <div className="space-y-4">
 <label className="block space-y-1 text-sm"><span>שם החיפוש</span><Input value={name} onChange={e=>setName(e.target.value)} maxLength={100}/></label>
 <label className="block space-y-1 text-sm"><span>מילות מפתח</span><Textarea value={keywords} onChange={e=>setKeywords(e.target.value)} placeholder="מחפש דירה, לקנות" rows={2}/></label>
 <label className="block space-y-1 text-sm"><span>מילות החרגה</span><Input value={exclude} onChange={e=>setExclude(e.target.value)}/></label>
 <div className="grid gap-3 sm:grid-cols-2"><label className="space-y-1 text-sm"><span>כוונת זיהוי</span><Select value={intent} onValueChange={setIntent}><SelectTrigger><SelectValue/></SelectTrigger><SelectContent>{Object.entries(MONITOR_INTENTS).map(([key,label])=><SelectItem key={key} value={key}>{label}</SelectItem>)}</SelectContent></Select></label>
 <label className="space-y-1 text-sm"><span>היקף סריקה</span><Select value={scope} onValueChange={setScope}><SelectTrigger><SelectValue/></SelectTrigger><SelectContent><SelectItem value="groups">קבוצות פייסבוק</SelectItem><SelectItem value="page">פוסטים ותגובות בדף</SelectItem><SelectItem value="both">קבוצות ודפים</SelectItem></SelectContent></Select></label></div>
 {scope!=='page'&&<div className="space-y-2"><label className="flex items-center gap-2 text-sm"><Checkbox checked={selectedOnly} onCheckedChange={v=>setSelectedOnly(v===true)}/>קבוצות נבחרות בלבד</label>{selectedOnly&&<div className="max-h-40 overflow-y-auto space-y-2">{groups.map(g=><label key={g.group_id} className="flex items-center gap-2 text-sm"><Checkbox checked={groupIds.includes(g.group_id)} onCheckedChange={v=>setGroupIds(toggle(groupIds,g.group_id,v===true))}/><span className="min-w-0 break-words">{g.group_name??g.group_id}</span></label>)}{!groups.length&&<p className="text-sm text-muted-foreground">אין קבוצות מחוברות</p>}</div>}</div>}
 {scope!=='groups'&&<div className="space-y-2"><p className="text-sm font-medium">דפים מחוברים</p>{pages.map(p=><label key={p.page_id} className="flex items-center gap-2 text-sm"><Checkbox checked={pageIds.includes(p.page_id)} onCheckedChange={v=>setPageIds(toggle(pageIds,p.page_id,v===true))}/>{p.page_name??p.page_id}</label>)}{!pages.length&&<p className="text-sm text-muted-foreground">אין דפים מחוברים</p>}</div>}
 <label className="block space-y-1 text-sm"><span>ערים ואזורים</span><Input value={cities} onChange={e=>setCities(e.target.value)}/></label>
 <div className="grid grid-cols-2 gap-3"><Input aria-label="תקציב מינימלי" placeholder="תקציב מ־₪" type="number" min={0} value={min} onChange={e=>setMin(e.target.value)}/><Input aria-label="תקציב מרבי" placeholder="תקציב עד ₪" type="number" min={0} value={max} onChange={e=>setMax(e.target.value)}/></div>
 <div className="flex justify-between gap-2"><Button variant="ghost" onClick={onClose}>ביטול</Button><Button disabled={busy||!name.trim()||!split(keywords).length} onClick={submit}>שמירה</Button></div>
 </div></DialogContent></Dialog>;
}
