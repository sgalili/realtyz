import ritaPointing from '@/assets/rita-pointing.webp';
import { cn } from '@/lib/utils';

export type RitaMood = 'enter' | 'idle' | 'cheer';

/** Rita peeks over the card corner: bounces in, floats softly, jumps when celebrating. CSS only. */
export function RitaMascot({ mood = 'idle', className }: { mood?: RitaMood; className?: string }) {
  return (
    <div className={cn('explainer-rita pointer-events-none', `explainer-rita-${mood}`, className)} aria-hidden>
      <div className="explainer-rita-float h-[76px] w-[76px] overflow-hidden rounded-full border-[3px] border-brand-gold bg-white shadow-[0_8px_24px_rgba(0,0,0,.35)]">
        <img src={ritaPointing} alt="" className="h-full w-full object-cover object-top" draggable={false} />
      </div>
    </div>
  );
}
