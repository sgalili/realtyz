import { useMemo, useState } from 'react';
import { X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { MediaMessage, type ChatMedia } from './MediaMessage';

export type ChatMediaItem = { id: string; media: ChatMedia; time: string; outgoing: boolean };

const TABS = [
  { key: 'visual', label: 'תמונות וסרטונים', kinds: ['image', 'video', 'sticker'] },
  { key: 'document', label: 'מסמכים', kinds: ['document'] },
  { key: 'audio', label: 'הקלטות', kinds: ['audio'] },
] as const;

/** Every photo, video, file and voice note of one conversation, newest first, inside the chat pane. */
export function ChatMediaGallery({ items, onClose, onJump }: { items: ChatMediaItem[]; onClose: () => void; onJump?: (id: string) => void }) {
  const sorted = useMemo(() => [...items].sort((a, b) => b.time.localeCompare(a.time)), [items]);
  const counts = TABS.map(tab => sorted.filter(item => (tab.kinds as readonly string[]).includes(item.media.kind)).length);
  const [tab, setTab] = useState<(typeof TABS)[number]['key']>(() => TABS[counts.findIndex(count => count > 0)]?.key ?? 'visual');
  const current = TABS.find(t => t.key === tab)!;
  const shown = sorted.filter(item => (current.kinds as readonly string[]).includes(item.media.kind));
  const day = (iso: string) => new Date(iso).toLocaleDateString('he-IL', { day: 'numeric', month: 'numeric', year: '2-digit' });
  return (
    <section dir="rtl" aria-label="מדיה בשיחה" className="flex min-h-0 flex-1 flex-col bg-card">
      <div className="flex shrink-0 items-center justify-between gap-2 border-b border-border px-3 py-2">
        <h3 className="text-base font-semibold">מדיה בשיחה ({sorted.length})</h3>
        <Button type="button" variant="ghost" size="icon" className="h-9 w-9" aria-label="חזרה לשיחה" title="חזרה לשיחה" onClick={onClose}><X className="h-[18px] w-[18px]" /></Button>
      </div>
      <div className="flex shrink-0 gap-1 border-b border-border px-2 py-1.5" role="tablist">
        {TABS.map((t, i) => <button key={t.key} type="button" role="tab" aria-selected={tab === t.key} onClick={() => setTab(t.key)} className={`rounded-full px-3 py-1 text-sm ${tab === t.key ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:bg-muted'}`}>{t.label} ({counts[i]})</button>)}
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto p-3">
        {!shown.length
          ? <p className="py-10 text-center text-sm text-muted-foreground">עדיין אין כאן {current.label} בשיחה הזו</p>
          : <div className={tab === 'visual' ? 'grid grid-cols-2 gap-2 sm:grid-cols-3' : 'space-y-2'}>
              {shown.map(item => <div key={item.id} className="min-w-0 rounded-lg border border-border bg-background p-1.5">
                <MediaMessage media={item.media} />
                <div className="mt-1 flex items-center justify-between gap-1 px-0.5 text-[11px] text-muted-foreground">
                  <span>{item.outgoing ? 'נשלח' : 'התקבל'} · {day(item.time)}</span>
                  {onJump && <button type="button" className="underline-offset-2 hover:underline" onClick={() => onJump(item.id)}>בשיחה</button>}
                </div>
              </div>)}
            </div>}
      </div>
    </section>
  );
}
