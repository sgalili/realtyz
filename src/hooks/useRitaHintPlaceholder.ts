import { useEffect, useMemo, useState } from 'react';
import { useSidebarCounts } from '@/hooks/useSidebarCounts';

/** Ideas for the broker's next message to Rita, chosen from what the account holds right now. */
export function ritaHints(c: Record<string, any> | undefined): string[] {
  const n = (k: string) => Number(c?.[k] ?? 0);
  const out: string[] = [];
  const listings = n('sellers') + n('landlords') + n('foundListings');
  if (n('buyers') > 0 && listings > 0) out.push('מצאי לי קונים מתאימים לנכסים שלי');
  if (n('buyers') > 0) out.push(`אילו מ${n('buyers').toLocaleString('he-IL')} הקונים שלי הכי חמים השבוע?`);
  if (listings > 0) out.push('פרסמי את הנכס האחרון שלי בקבוצות הפייסבוק');
  if (n('clients') > 0) out.push('מי מהלקוחות שלי לא קיבל ממני מענה כבר שבוע?');
  if (n('chats') > 0) out.push('סכמי לי את השיחות האחרונות עם הלקוחות');
  if (listings === 0) out.push('ייבאי את הנכסים שלי מיד2');
  if (n('clients') === 0) out.push('ייבאי את אנשי הקשר שלי מהוואטסאפ');
  out.push('איך אני משיג השבוע לקוחות חדשים?', 'קבעי לי תזכורת להתקשר מחר בעשר', 'שלחי הסכם תיווך לחתימה דיגיטלית', 'כתבי לי מודעה מושכת לדירה');
  return out;
}

/** A placeholder that types an idea, holds it, erases it and types the next, while the field is empty and not focused. */
/** The typed idea and the whole idea behind it (so a tap can turn it into real text). */
export function useRitaHintPlaceholder(active: boolean, fallback = 'כתבו לריטה'): { shown: string; full: string } {
  const counts = useSidebarCounts();
  const hints = useMemo(() => ritaHints(counts.data as Record<string, any> | undefined), [counts.data]);
  const [shown, setShown] = useState(fallback);
  const [full, setFull] = useState('');
  useEffect(() => {
    if (!active || !hints.length || (typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches)) { setShown(active && hints[0] ? hints[0] : fallback); return; }
    let i = 0; let pos = 0; let erasing = false; let timer = 0;
    const tick = () => {
      const target = hints[i % hints.length]!;
      setFull(target);
      if (!erasing) {
        pos += 1; setShown(target.slice(0, pos));
        if (pos >= target.length) { erasing = true; timer = window.setTimeout(tick, 2200); return; }
        timer = window.setTimeout(tick, 55);
      } else {
        pos -= 1; setShown(target.slice(0, Math.max(0, pos)));
        if (pos <= 0) { erasing = false; i += 1; timer = window.setTimeout(tick, 400); return; }
        timer = window.setTimeout(tick, 25);
      }
    };
    timer = window.setTimeout(tick, 600);
    return () => window.clearTimeout(timer);
  }, [active, hints, fallback]);
  return { shown, full: active ? (full || (shown !== fallback ? shown : '')) : '' };
}
