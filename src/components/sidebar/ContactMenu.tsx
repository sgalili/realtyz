import { useState } from 'react';
import { ChevronDown, MessageCircle, MessageSquareText } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { RitaAvatar } from '@/components/RitaAvatar';
import { WhatsAppIcon } from '@/components/properties/WhatsAppIcon';
import { officialWaLink } from '@/lib/officialWa';
import { AppFeedback } from './AppFeedback';

export function ContactMenu({ onRita, onHuman }: { onRita: () => void; onHuman?: () => void }) {
  const [open,setOpen]=useState(false);const [feedback,setFeedback]=useState(false);
  return <div className="w-full" dir="rtl"><Button variant="ghost" className="min-h-12 w-full justify-start gap-3 text-base" aria-expanded={open} onClick={()=>setOpen(value=>!value)}><MessageCircle className="h-6 w-6 shrink-0"/>יצירת קשר<ChevronDown className={`ms-auto h-4 w-4 ${open?'rotate-180':''}`}/></Button>
    {open&&<div className="space-y-1 ps-3"><Button variant="ghost" className="min-h-12 w-full justify-start gap-3 text-base" onClick={onRita}><RitaAvatar className="h-7 w-7 shrink-0"/>שיחה עם ריטה AI</Button><Button asChild variant="ghost" className="min-h-12 w-full justify-start gap-3 text-base"><a href={officialWaLink('שלום, אשמח לשיחה עם נציג אנושי ב TORAFF')} target="_blank" rel="noopener noreferrer" onClick={onHuman}><WhatsAppIcon className="h-6 w-6 shrink-0 text-social-whatsapp"/>שיחה עם נציג אנושי</a></Button><Button variant="ghost" className="min-h-12 w-full justify-start gap-3 text-base" aria-expanded={feedback} onClick={()=>setFeedback(value=>!value)}><MessageSquareText className="h-6 w-6 shrink-0"/>פידבק</Button>{feedback&&<div className="px-1 py-3"><AppFeedback /></div>}</div>}
  </div>;
}