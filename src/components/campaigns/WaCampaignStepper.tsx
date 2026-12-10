import { Check } from 'lucide-react';
import { Button } from '@/components/ui/button';

/** Edge to edge step circles joined by a bar: green outline for the current step, green fill once done. */
export function WaCampaignStepper({ steps, current, done, onOpen }: { steps: string[]; current: number; done: boolean[]; onOpen: (index: number) => void }) {
  return <div className="space-y-2" aria-label="שלבי יצירת הקמפיין">
    <ol className="flex w-full items-start">
      {steps.map((label, index) => {
        const complete = done[index] === true && index !== current;
        const active = index === current;
        return <li key={label} className="relative flex min-w-0 flex-1 flex-col items-center gap-1">
          {index > 0 && <span aria-hidden className={`absolute top-[15px] h-0.5 w-full ${done[index - 1] ? 'bg-success' : 'bg-foreground'}`} style={{ insetInlineStart: '-50%' }} />}
          <Button variant="ghost" type="button" onClick={() => onOpen(index)} aria-current={active ? 'step' : undefined} aria-label={`${label}${complete ? ' הושלם' : ''}`}
            className={`relative z-10 flex !h-8 !w-8 !min-h-8 !p-0 !shadow-none !bg-none items-center justify-center !rounded-full !border-2 text-sm font-bold disabled:cursor-not-allowed ${complete ? '!border-success !bg-success !text-success-foreground' : active ? '!border-success !bg-foreground !text-background' : '!border-foreground !bg-foreground !text-background'}`}>
            {complete ? <Check className="h-4 w-4" /> : index + 1}
          </Button>
          <span className={`truncate text-[13px] ${active ? 'font-bold text-foreground' : 'text-muted-foreground'}`}>{label}</span>
        </li>;
      })}
    </ol>
  </div>;
}
