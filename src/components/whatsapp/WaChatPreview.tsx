import type { ReactNode } from 'react';

/**
 * A message exactly as the recipient sees it in WhatsApp: the chat header with who it goes to and from where,
 * the wallpaper and the sent bubble with the time. The same frame for personal and official sends.
 */
export function WaChatPreview({ avatar, title, subtitle, children }: { avatar: ReactNode; title: string; subtitle: string; children: ReactNode }) {
  return <div dir="rtl" className="overflow-hidden rounded-xl border border-black/5">
    <div className="flex items-center gap-2 bg-[#008069] px-2.5 py-1.5 text-white">
      {avatar}
      <span className="min-w-0 leading-tight"><span className="block truncate text-[13px] font-semibold">{title}</span><span className="block truncate text-[10px] opacity-80">{subtitle}</span></span>
    </div>
    <div className="bg-[#efeae2] p-2.5" style={{ backgroundImage: 'radial-gradient(rgba(0,0,0,.035) 1px, transparent 1px)', backgroundSize: '14px 14px' }}>
      <div className="relative ms-6 rounded-lg rounded-tl-none bg-[#d9fdd3] px-2.5 pb-4 pt-1.5 text-[14px] leading-relaxed text-[#111b21] shadow-[0_1px_0.5px_rgba(11,20,26,.13)]">
        <span aria-hidden className="absolute -left-2 top-0 h-0 w-0 border-r-[8px] border-t-[8px] border-r-transparent border-t-[#d9fdd3]" />
        {children}
        <span className="absolute bottom-1 right-2 text-[10px] text-[#667781]">{new Date().toLocaleTimeString('he-IL', { hour: '2-digit', minute: '2-digit' })}</span>
      </div>
    </div>
  </div>;
}
