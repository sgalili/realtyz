import ritaPointing from '@/assets/rita-pointing.webp';
import { cn } from '@/lib/utils';

export type RitaMood = 'enter' | 'idle' | 'cheer';

/** Rita peeks over the card in a spinning rainbow ring: bounces in, floats, jumps when celebrating. CSS only. */
export function RitaMascot({ mood = 'idle', className }: { mood?: RitaMood; className?: string }) {
  return (
    <div className={cn('pointer-events-none', `explainer-rita-${mood}`, className)} aria-hidden>
      <div className="explainer-rita-float">
        <div className="explainer-rita-ring">
          <div className="h-[78px] w-[78px] overflow-hidden rounded-full bg-white">
            <img src={ritaPointing} alt="" className="h-full w-full object-cover object-top" draggable={false} />
          </div>
        </div>
      </div>
    </div>
  );
}
