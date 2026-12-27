import { Check, CheckCheck, Clock, Send, Trash2 } from 'lucide-react';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import { MediaMessage } from './MediaMessage';
import { personalWaFailureText, personalWaStatusRank, type PersonalWaChatMessage } from '@/lib/personalWaChats';

/** Day line label like WhatsApp: today, yesterday, otherwise weekday and date. */
export function chatDayLabel(iso: string, now = new Date()): string {
  const day = new Date(iso);
  const key = (d: Date) => d.toLocaleDateString('en-CA', { timeZone: 'Asia/Jerusalem' });
  const yesterday = new Date(now.getTime() - 86_400_000);
  if (key(day) === key(now)) return 'היום';
  if (key(day) === key(yesterday)) return 'אתמול';
  return day.toLocaleDateString('he-IL', { timeZone: 'Asia/Jerusalem', weekday: 'long', day: 'numeric', month: 'long', year: day.getFullYear() === now.getFullYear() ? undefined : 'numeric' });
}

const chatTime = (iso: string) => new Date(iso).toLocaleTimeString('he-IL', { timeZone: 'Asia/Jerusalem', hour: '2-digit', minute: '2-digit' });

/** One sent, two delivered, two blue read; a clock while it waits. */
export function Ticks({ status }: { status: string }) {
  const rank = personalWaStatusRank(status);
  if (rank < 0) return <span className="font-bold text-destructive" title="לא נשלחה" aria-label="לא נשלחה">!</span>;
  if (rank === 0) return <Clock className="h-3.5 w-3.5" aria-label="ממתינה לשליחה" />;
  if (rank === 1) return <Check className="h-4 w-4" aria-label="נשלחה" />;
  return <CheckCheck className="h-4 w-4" style={rank >= 3 ? { color: '#53bdeb' } : undefined} aria-label={rank >= 3 ? 'נקראה' : 'נמסרה'} />;
}

type Side = { name: string; photo: string | null };

export function PersonalWaChatBubbles({ messages, me, contact, onContact, onOrigin, onDeleteGroup }: { messages: PersonalWaChatMessage[]; me: Side; contact: Side; onContact: () => void; onOrigin: () => void; onDeleteGroup?: (chat: string) => void }) {
  let lastDay = '';
  return <>{messages.map(message => {
    const day = chatDayLabel(message.time);
    const showDay = day !== lastDay; lastDay = day;
    const out = message.outgoing;
    const who = out ? me : contact;
    const avatar = <Avatar className="h-8 w-8 shrink-0">{who.photo && <AvatarImage src={who.photo} alt="" />}<AvatarFallback className="text-xs">{who.name.slice(0, 1)}</AvatarFallback></Avatar>;
    return <div key={message.id} className="space-y-3">
      {showDay && <div role="separator" aria-label={day} className="flex items-center gap-3 py-1 text-xs text-muted-foreground"><span className="h-px flex-1 bg-border" /><span className="rounded-full bg-muted px-3 py-1 font-medium">{day}</span><span className="h-px flex-1 bg-border" /></div>}
      {/* RTL: incoming sits on the right with its avatar first, outgoing on the left with its avatar last. */}
      <div data-message-id={message.id} className={`flex items-start gap-2 ${out ? 'justify-end' : 'justify-start'}`}>
        {!out && <button type="button" className="shrink-0 rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring" aria-label={`כרטיס הלקוח של ${contact.name}`} onClick={onContact}>{avatar}</button>}
        <article className={`relative max-w-[78%] rounded-lg px-3 py-1.5 text-sm leading-snug ${out ? 'bg-whatsapp-bubble-out' : 'border border-slate-300 bg-whatsapp-bubble-in'}`}>
          {/* Small tail pointing at the sender's photo. */}
          <span aria-hidden className={`absolute top-2.5 h-2.5 w-2.5 rotate-45 ${out ? '-left-[5px] bg-whatsapp-bubble-out' : '-right-[5px] border-r border-t border-slate-300 bg-whatsapp-bubble-in'}`} />
          <div className="relative">
            {message.media && <MediaMessage media={message.media} />}
            <p className="whitespace-pre-wrap break-words">{message.body || (!message.media ? 'הודעת מדיה' : '')}</p>
            <div dir="ltr" className="mt-0.5 flex items-center justify-between gap-2 text-[11px] text-muted-foreground">
              <span className="inline-flex items-center gap-1"><span>{chatTime(message.time)}</span>{out && <Ticks status={message.status} />}</span>
              {message.initiated && <Button variant="ghost" size="icon" className="h-5 w-5 text-social-whatsapp" aria-label="מקור הודעה אישית יזומה" onClick={onOrigin}><Send className="h-3 w-3" /></Button>}
            </div>
            {out && personalWaStatusRank(message.status) < 0 && <p role="alert" className="mt-1 text-xs font-medium text-destructive">{personalWaFailureText(message.error, message.chat) ?? 'לא נשלחה'}</p>}
            {out && personalWaStatusRank(message.status) < 0 && onDeleteGroup && /@g\.us$/.test(message.chat) && <button type="button" className="mt-1 inline-flex items-center gap-1 text-xs font-semibold text-destructive underline-offset-2 hover:underline" onClick={() => onDeleteGroup(message.chat)}><Trash2 className="h-3.5 w-3.5" aria-hidden />מחיקת הקבוצה מכל המערכת</button>}
          </div>
        </article>
        {out && avatar}
      </div>
    </div>;
  })}</>;
}
