import { Calculator, Compass, MessageCircleQuestion } from 'lucide-react';
import { CATEGORY_LOOK } from '@/components/knowledge/categoryLook';
import { KNOWLEDGE_CATEGORIES } from '@/lib/site/knowledgeCategories';

/**
 * The first screen of the general guide: every kind of help in one calm view.
 * Three main doors (tour, questions, calculators), then the professional guides by topic.
 */
export function HelpHub({ onTour, onOpen }: { onTour: () => void; onOpen: (to: string) => void }) {
  const main = [
    { label: 'סיור מודרך', icon: Compass, color: '#d4a017', run: onTour },
    { label: 'שאלות ותשובות', icon: MessageCircleQuestion, color: '#2563eb', run: () => onOpen('/faq') },
    { label: 'מחשבונים', icon: Calculator, color: '#06b6c4', run: () => onOpen('/tools') },
  ];
  return <div className="space-y-4 pt-1">
    <div className="grid grid-cols-3 gap-2">
      {main.map(m => <button key={m.label} type="button" onClick={m.run} className="help-hub-tile flex flex-col items-center gap-2 rounded-2xl px-1 py-3">
        <span className="flex h-11 w-11 items-center justify-center rounded-xl text-white shadow-[inset_0_1px_0_rgba(255,255,255,.35),0_3px_0_rgba(0,0,0,.3)]" style={{ background: m.color }}><m.icon className="h-6 w-6" aria-hidden /></span>
        <span className="text-[14px] font-bold leading-tight text-white">{m.label}</span>
      </button>)}
    </div>
    <div className="space-y-2">
      <p className="text-center text-[15px] font-bold text-[#f6e27a]">מדריכים מקצועיים לפי נושא</p>
      <div className="grid grid-cols-3 gap-2">
        {KNOWLEDGE_CATEGORIES.map(c => { const L = CATEGORY_LOOK[c.key]; return <button key={c.key} type="button" onClick={() => onOpen(`/learn?cat=${c.key}`)} className="help-hub-tile flex flex-col items-center gap-1.5 rounded-xl px-1 py-2.5">
          <L.icon className="h-6 w-6" style={{ color: L.color }} aria-hidden />
          <span className="text-[13px] font-semibold leading-tight text-white/90">{L.short}</span>
        </button>; })}
      </div>
      <button type="button" onClick={() => onOpen('/learn')} className="mx-auto block text-[13px] font-semibold text-white/60 underline-offset-4 hover:text-white hover:underline">לכל מרכז הידע</button>
    </div>
  </div>;
}
