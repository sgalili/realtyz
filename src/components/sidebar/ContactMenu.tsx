import { useState } from 'react';
import { ChevronDown, CircleHelp, MessageCircle, MessageSquareWarning } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { RitaAvatar } from '@/components/RitaAvatar';
import { WhatsAppIcon } from '@/components/properties/WhatsAppIcon';
import { humanSupportLink } from '@/lib/humanSupport';
import { useNavigate } from '@/lib/router-compat';

const item='min-h-11 w-full justify-start gap-3 px-3 text-sm font-medium';
const box='flex h-7 w-7 shrink-0 items-center justify-center';

export function ContactMenu({ onRita, onHuman, onFeedback }: { onRita: () => void; onHuman?: () => void; onFeedback?: () => void }) {
  const [open,setOpen]=useState(false); const navigate=useNavigate();
  return <div className="w-full" dir="rtl"><Button variant="ghost" className="h-auto min-h-9 w-full justify-start gap-3 px-3 py-2.5 text-sm font-medium" aria-expanded={open} onClick={()=>setOpen(value=>!value)}><MessageCircle className="h-4 w-4 shrink-0 text-social-whatsapp"/>יצירת קשר<ChevronDown className={`ms-auto h-4 w-4 ${open?'rotate-180':''}`}/></Button>
    {open&&<div className="space-y-1 ps-3">
      {/* Four rows in one shape: the same height, a 28px icon box and the label on one line. FAQ follows the open environment (brokers only or full). */}
      <Button variant="ghost" className={item} onClick={()=>{setOpen(false);onFeedback?.();navigate('/faq');}}><span className={box}><CircleHelp className="h-6 w-6 text-primary"/></span>שאלות ותשובות</Button>
      <Button variant="ghost" className={item} onClick={()=>{setOpen(false);onRita();}}><span className={box}><RitaAvatar className="h-7 w-7"/></span>שיחה עם ריטה</Button>
      <Button asChild variant="ghost" className={item}><a href={humanSupportLink()} target="_blank" rel="noopener noreferrer" onClick={()=>{setOpen(false);onHuman?.();}}><span className={box}><WhatsAppIcon className="h-6 w-6 text-social-whatsapp"/></span>שיחה עם נציג אנושי</a></Button>
      <Button variant="ghost" className={item} onClick={()=>{setOpen(false);onFeedback?.();navigate('/feedback');}}><span className={box}><MessageSquareWarning className="h-6 w-6 text-warning"/></span>דווחו לנו</Button>
    </div>}
  </div>;
}