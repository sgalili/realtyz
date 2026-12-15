import { useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Smile } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import data from './emojiData.json';

// Unicode ordering within the familiar WhatsApp category sequence; native glyphs follow the user's device.
const categories = [
  { label: 'פרצופים ואנשים', icon: '😀', groups: [0, 1] },
  { label: 'חיות וטבע', icon: '🐻', groups: [3] },
  { label: 'אוכל ומשקאות', icon: '🍔', groups: [4] },
  { label: 'פעילויות', icon: '⚽', groups: [6] },
  { label: 'נסיעות ומקומות', icon: '🚗', groups: [5] },
  { label: 'חפצים', icon: '💡', groups: [7] },
  { label: 'סמלים', icon: '❤️', groups: [8] },
  { label: 'דגלים', icon: '🏁', groups: [9] },
];
const pages = categories.map(category => ({ ...category, entries: data.filter(item => category.groups.includes(item.group)).sort((a, b) => a.order - b.order) }));

export function ChatEmojiPicker({ onSelect }: { onSelect: (emoji: string) => void }) {
  const [open, setOpen] = useState(false);
  const [page, setPage] = useState(0);
  const [skin, setSkin] = useState(0);
  const track = useRef<HTMLDivElement>(null);
  const go = (next: number) => { const value = Math.max(0, Math.min(pages.length - 1, next)); setPage(value); track.current?.scrollTo({ left: value * track.current.clientWidth, behavior: 'instant' }); };
  return <Popover open={open} onOpenChange={value => { setOpen(value); if (value) setPage(0); }}>
    <PopoverTrigger asChild><Button type="button" variant="ghost" size="icon" className="wa-bare-icon h-10 w-10 shrink-0 rounded-full [&_svg]:!size-[22px] text-[#54656f]/55 !border-0 !bg-transparent !bg-none !shadow-none focus-visible:!ring-0 focus-visible:!ring-offset-0 focus-visible:text-primary hover:!bg-transparent data-[state=open]:!bg-transparent" title="בחירת אימוג׳י" aria-label="בחירת אימוג׳י"><Smile strokeWidth={1.7} /></Button></PopoverTrigger>
    <PopoverContent side="top" align="start" dir="rtl" className="w-[min(360px,calc(100vw-24px))] p-2">
      <div className="flex items-center justify-between gap-1">
        <Button type="button" variant="ghost" size="icon-sm" aria-label="קטגוריה קודמת" disabled={page === 0} onClick={() => go(page - 1)}><ChevronRight className="h-4 w-4" /></Button>
        <span className="text-sm font-medium">{pages[page]?.label}</span>
        <Button type="button" variant="ghost" size="icon-sm" aria-label="קטגוריה הבאה" disabled={page === pages.length - 1} onClick={() => go(page + 1)}><ChevronLeft className="h-4 w-4" /></Button>
      </div>
      <div className="flex justify-between border-b border-border" aria-label="קטגוריות אימוג׳ים">{pages.map((category, index) => <Button type="button" key={category.label} variant="ghost" size="icon-sm" aria-label={category.label} aria-pressed={page === index} className={page === index ? 'bg-accent' : ''} onClick={() => go(index)}>{category.icon}</Button>)}</div>
      <div ref={track} dir="ltr" className="flex snap-x snap-mandatory overflow-x-auto overscroll-x-contain" onScroll={event => { const element = event.currentTarget; if (element.clientWidth) setPage(Math.round(element.scrollLeft / element.clientWidth)); }}>
        {pages.map((category, index) => <section key={category.label} aria-label={category.label} className="h-60 w-full shrink-0 snap-start overflow-y-auto" dir="rtl">
          {Math.abs(page - index) <= 1 && <div className="grid grid-cols-8 py-1">{category.entries.map(entry => { const emoji = skin ? entry.skins[skin - 1] ?? entry.emoji : entry.emoji; return <Button key={entry.emoji} type="button" variant="ghost" size="icon-sm" className="h-9 w-full text-xl font-normal" aria-label={`הוספת ${emoji}`} onClick={() => onSelect(emoji)}>{emoji}</Button>; })}</div>}
        </section>)}
      </div>
      <div className="flex items-center justify-end gap-1 border-t border-border pt-1" aria-label="גוון עור">{['✋', '✋🏻', '✋🏼', '✋🏽', '✋🏾', '✋🏿'].map((emoji, index) => <Button type="button" key={emoji} variant="ghost" size="icon-sm" aria-label={`גוון עור ${emoji}`} aria-pressed={skin === index} onClick={() => setSkin(index)} className={skin === index ? 'bg-accent' : ''}>{emoji}</Button>)}</div>
    </PopoverContent>
  </Popover>;
}