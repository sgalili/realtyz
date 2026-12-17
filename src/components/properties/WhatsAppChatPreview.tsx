import { ArrowRight, CheckCheck, MoreVertical, Phone, Video } from 'lucide-react';

export type ChatPreviewAttachment = { image?: string | null; title: string; subtitle?: string | null; domain: string };

/**
 * A faithful look at what the client will see in WhatsApp: the green header with the client's photo and name,
 * the beige wallpaper, and the outgoing green bubble with its link card, text, time and blue ticks.
 */
export function WhatsAppChatPreview({ contactName, contactAvatar, senderLabel, text, attachments = [], className = '' }: {
  contactName: string;
  contactAvatar?: string | null;
  senderLabel?: string;
  text: string;
  attachments?: ChatPreviewAttachment[];
  className?: string;
}) {
  const time = new Date().toLocaleTimeString('he-IL', { hour: '2-digit', minute: '2-digit' });
  return <div dir="rtl" aria-label="תצוגה מקדימה של ההודעה בוואטסאפ" className={`overflow-hidden rounded-[1.4rem] border-[6px] border-neutral-900 bg-neutral-900 shadow-lg ${className}`}>
    <div className="flex items-center gap-2 bg-[#008069] px-2.5 py-2 text-white">
      <ArrowRight className="h-5 w-5 shrink-0" aria-hidden />
      {contactAvatar
        ? <img src={contactAvatar} alt="" className="h-9 w-9 shrink-0 rounded-full object-cover" />
        : <span aria-hidden className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#dfe5e7] text-sm font-bold text-[#54656f]">{contactName.trim().charAt(0) || '?'}</span>}
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[15px] font-semibold leading-tight">{contactName}</span>
        <span className="block truncate text-[11px] text-white/80">{senderLabel ?? 'מחובר/ת'}</span>
      </span>
      <Video className="h-5 w-5 shrink-0" aria-hidden /><Phone className="h-[18px] w-[18px] shrink-0" aria-hidden /><MoreVertical className="h-5 w-5 shrink-0" aria-hidden />
    </div>
    <div className="max-h-[46dvh] min-h-48 overflow-y-auto overscroll-contain bg-[#efeae2] px-2.5 py-3" style={{ backgroundImage: 'radial-gradient(rgba(0,0,0,0.045) 1px, transparent 1.2px)', backgroundSize: '14px 14px' }}>
      <p className="mx-auto mb-2 w-fit rounded-md bg-white/90 px-2 py-0.5 text-[11px] text-[#54656f] shadow-sm">היום</p>
      <div className="relative ms-auto max-w-[88%] rounded-lg rounded-tl-none bg-[#d9fdd3] p-1 text-[#111b21] shadow-sm">
        <span aria-hidden className="absolute -left-2 top-0 h-0 w-0 border-r-[8px] border-t-[10px] border-r-transparent border-t-[#d9fdd3]" />
        {attachments.map((a, i) => <div key={i} className="mb-1 overflow-hidden rounded-md bg-[#c7f0c0]/70">
          {a.image && <img src={a.image} alt="" className="aspect-[1.9] w-full object-cover" />}
          <div className="px-2 py-1.5">
            <p className="line-clamp-2 text-[13px] font-semibold leading-snug">{a.title}</p>
            {a.subtitle && <p className="line-clamp-1 text-[12px] text-[#54656f]">{a.subtitle}</p>}
            <p className="text-[11px] text-[#667781]" dir="ltr">{a.domain}</p>
          </div>
        </div>)}
        <p className="whitespace-pre-wrap break-words px-1.5 pt-0.5 text-[14.5px] leading-[1.45] [overflow-wrap:anywhere]">{linkify(text)}</p>
        <p className="flex items-center justify-end gap-1 px-1.5 pb-0.5 text-[11px] text-[#667781]" dir="ltr"><CheckCheck className="h-4 w-4 text-[#53bdeb]" aria-hidden />{time}</p>
      </div>
    </div>
    <div className="flex items-center gap-2 bg-[#f0f2f5] px-2 py-1.5">
      <span className="h-8 flex-1 rounded-full bg-white px-3 text-[13px] leading-8 text-[#8696a0]">הודעה</span>
      <span aria-hidden className="h-8 w-8 rounded-full bg-[#00a884]" />
    </div>
  </div>;
}

function linkify(text: string) {
  return text.split(/(https?:\/\/\S+)/g).map((part, i) => /^https?:\/\//.test(part)
    ? <span key={i} className="text-[#027eb5] underline" dir="ltr">{part}</span>
    : part);
}
