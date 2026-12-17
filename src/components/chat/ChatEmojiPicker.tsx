import { useMemo, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Search, Smile, X } from 'lucide-react';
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
type Entry = (typeof data)[number];
const byEmoji = new Map(data.map(item => [item.emoji, item]));

// The emojis this person used last, newest first, kept on this device between visits.
const RECENT_KEY = 'toraff:emoji-recent';
const readRecent = (): string[] => { try { const v = JSON.parse(localStorage.getItem(RECENT_KEY) ?? '[]'); return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string').slice(0, 32) : []; } catch { return []; } };
const rememberEmoji = (emoji: string) => { try { localStorage.setItem(RECENT_KEY, JSON.stringify([emoji, ...readRecent().filter(x => x !== emoji)].slice(0, 32))); } catch { /* private mode */ } };

// Names in Hebrew and English (Unicode CLDR), loaded only when the search is used.
let names: Promise<Record<string, string>> | null = null;
const loadNames = () => (names ??= import('./emojiNames.json').then(m => m.default as Record<string, string>));
const flagName = (emoji: string) => {
  const cps = [...emoji].map(c => c.codePointAt(0) ?? 0);
  if (cps.length !== 2 || cps.some(c => c < 0x1f1e6 || c > 0x1f1ff)) return '';
  const code = String.fromCharCode(...cps.map(c => c - 0x1f1e6 + 65));
  try { return `${new Intl.DisplayNames(['he'], { type: 'region' }).of(code) ?? ''} ${new Intl.DisplayNames(['en'], { type: 'region' }).of(code) ?? ''} דגל flag`.toLowerCase(); } catch { return ''; }
};

export function ChatEmojiPicker({ onSelect }: { onSelect: (emoji: string) => void }) {
  const [open, setOpen] = useState(false);
  const [page, setPage] = useState(0);
  const [skin, setSkin] = useState(0);
  const track = useRef<HTMLDivElement>(null);
  const [recent, setRecent] = useState<string[]>([]);
  const [query, setQuery] = useState('');
  const [nameMap, setNameMap] = useState<Record<string, string> | null>(null);
  // Recently used come first, as their own page, whenever there are any.
  const all = useMemo(() => {
    const recentEntries = recent.map(emoji => byEmoji.get(emoji) ?? { emoji, group: -1, order: 0, skins: [] as string[] }) as Entry[];
    return recentEntries.length ? [{ label: 'בשימוש לאחרונה', icon: '🕘', groups: [] as number[], entries: recentEntries }, ...pages] : pages;
  }, [recent]);
  const results = useMemo(() => {
    const q = query.trim().toLowerCase(); if (!q || !nameMap) return null;
    const words = q.split(/\s+/);
    return data.filter(item => { const name = nameMap[item.emoji] ?? flagName(item.emoji); return !!name && words.every(w => name.includes(w)); }).slice(0, 160);
  }, [query, nameMap]);
  const pick = (emoji: string) => { rememberEmoji(emoji); onSelect(emoji); };
  const go = (next: number) => { const value = Math.max(0, Math.min(all.length - 1, next)); setPage(value); track.current?.scrollTo({ left: value * track.current.clientWidth, behavior: 'instant' }); };
  const cell = (entry: Entry) => { const emoji = skin ? entry.skins[skin - 1] ?? entry.emoji : entry.emoji; return <Button key={entry.emoji} type="button" variant="ghost" size="icon-sm" className="h-9 w-full text-xl font-normal" aria-label={`הוספת ${emoji}`} onClick={() => pick(emoji)}>{emoji}</Button>; };
  return <Popover open={open} onOpenChange={value => { setOpen(value); if (value) { setRecent(readRecent()); setPage(0); setQuery(''); } }}>
    <PopoverTrigger asChild><Button type="button" variant="ghost" size="icon" className="wa-bare-icon h-10 w-10 shrink-0 rounded-full [&_svg]:!size-[22px] text-[#54656f]/55 !border-0 !bg-transparent !bg-none !shadow-none focus-visible:!ring-0 focus-visible:!ring-offset-0 focus-visible:text-primary hover:!bg-transparent data-[state=open]:!bg-transparent" title="בחירת אימוג׳י" aria-label="בחירת אימוג׳י"><Smile strokeWidth={1.7} /></Button></PopoverTrigger>
    <PopoverContent side="top" align="start" dir="rtl" className="w-[min(360px,calc(100vw-24px))] p-2">
      <label className="mb-1 flex h-8 items-center gap-1.5 rounded-full bg-muted px-2.5 text-sm">
        <Search className="h-3.5 w-3.5 shrink-0 text-muted-foreground" aria-hidden />
        <input type="search" value={query} onFocus={() => { void loadNames().then(setNameMap); }} onChange={event => { setQuery(event.target.value); void loadNames().then(setNameMap); }} placeholder="חיפוש אימוג׳י בעברית או באנגלית" aria-label="חיפוש אימוג׳י" className="min-w-0 flex-1 bg-transparent outline-none placeholder:text-muted-foreground [&::-webkit-search-cancel-button]:hidden" />
        {query && <button type="button" aria-label="ניקוי החיפוש" onClick={() => setQuery('')} className="text-muted-foreground"><X className="h-3.5 w-3.5" /></button>}
      </label>
      {query.trim() ? <section aria-label="תוצאות החיפוש" className="h-[19.5rem] overflow-y-auto" dir="rtl">
        {!results ? <p className="py-6 text-center text-xs text-muted-foreground">טוען…</p> : results.length ? <div className="grid grid-cols-8 py-1">{results.map(cell)}</div> : <p className="py-6 text-center text-xs text-muted-foreground">לא נמצא אימוג׳י מתאים</p>}
      </section> : <>
      <div className="flex items-center justify-between gap-1">
        <Button type="button" variant="ghost" size="icon-sm" aria-label="קטגוריה קודמת" disabled={page === 0} onClick={() => go(page - 1)}><ChevronRight className="h-4 w-4" /></Button>
        <span className="text-sm font-medium">{all[page]?.label}</span>
        <Button type="button" variant="ghost" size="icon-sm" aria-label="קטגוריה הבאה" disabled={page === all.length - 1} onClick={() => go(page + 1)}><ChevronLeft className="h-4 w-4" /></Button>
      </div>
      <div className="flex justify-between border-b border-border" aria-label="קטגוריות אימוג׳ים">{all.map((category, index) => <Button type="button" key={category.label} variant="ghost" size="icon-sm" aria-label={category.label} aria-pressed={page === index} className={page === index ? 'bg-accent' : ''} onClick={() => go(index)}>{category.icon}</Button>)}</div>
      <div ref={track} dir="ltr" className="flex snap-x snap-mandatory overflow-x-auto overscroll-x-contain" onScroll={event => { const element = event.currentTarget; if (element.clientWidth) setPage(Math.round(element.scrollLeft / element.clientWidth)); }}>
        {all.map((category, index) => <section key={category.label} aria-label={category.label} className="h-60 w-full shrink-0 snap-start overflow-y-auto" dir="rtl">
          {Math.abs(page - index) <= 1 && <div className="grid grid-cols-8 py-1">{category.entries.map(cell)}</div>}
        </section>)}
      </div></>}
      <div className="flex items-center justify-end gap-1 border-t border-border pt-1" aria-label="גוון עור">{['✋', '✋🏻', '✋🏼', '✋🏽', '✋🏾', '✋🏿'].map((emoji, index) => <Button type="button" key={emoji} variant="ghost" size="icon-sm" aria-label={`גוון עור ${emoji}`} aria-pressed={skin === index} onClick={() => setSkin(index)} className={skin === index ? 'bg-accent' : ''}>{emoji}</Button>)}</div>
    </PopoverContent>
  </Popover>;
}