import { useState } from 'react';
import { ChevronDown, MessageCircle, MessageSquareText } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { RitaAvatar } from '@/components/RitaAvatar';
import { WhatsAppIcon } from '@/components/properties/WhatsAppIcon';
import { humanSupportLink } from '@/lib/humanSupport';
import { useNavigate } from '@/lib/router-compat';

export function ContactMenu({ onRita, onHuman, onFeedback }: { onRita: () => void; onHuman?: () => void; onFeedback?: () => void }) {
  const [open,setOpen]=useState(false); const navigate=useNavigate();
  return <div className="w-full" dir="rtl"><Button variant="ghost" className="h-auto min-h-9 w-full justify-start gap-3 px-3 py-2.5 text-sm font-medium" aria-expanded={open} onClick={()=>setOpen(value=>!value)}><MessageCircle className="h-4 w-4 shrink-0 text-social-whatsapp"/>יצירת קשר<ChevronDown className={`ms-auto h-4 w-4 ${open?'rotate-180':''}`}/></Button>
    {open&&<div className="space-y-1 ps-3"><Button variant="ghost" className="min-h-10 w-full justify-start gap-3 text-sm font-medium" onClick={()=>{setOpen(false);onRita();}}><RitaAvatar className="h-7 w-7 shrink-0"/>שיחה עם ריטה</Button><Button asChild variant="ghost" className="min-h-10 w-full justify-start gap-3 text-sm font-medium"><a href={humanSupportLink()} target="_blank" rel="noopener noreferrer" onClick={()=>{setOpen(false);onHuman?.();}}><WhatsAppIcon className="h-6 w-6 shrink-0 text-social-whatsapp"/>שיחה עם נציג אנושי</a></Button><Button variant="ghost" className="h-auto min-h-9 w-full justify-start gap-3 px-3 py-2.5 text-sm font-medium" onClick={()=>{setOpen(false);onFeedback?.();navigate('/feedback');}}><MessageSquareText className="h-4 w-4 shrink-0"/>פידבק</Button></div>}
  </div>;
}