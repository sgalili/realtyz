import { Check, ChevronLeft, ChevronRight } from 'lucide-react';
import { Button } from '@/components/ui/button';

/** Silver stages, green completion and a light current stage, without restoring a number after completion. */
export function WaCampaignStepper({ steps, current, done, onOpen, hints = [], errors = [], onPrev, onNext }: { steps: string[]; current: number; done: boolean[]; onOpen: (index: number) => void; hints?: (string | null | undefined)[]; /** A short red note under a step that blocks the next one. */ errors?: (string | null | undefined)[]; /** Shown only when going back one step is possible. */ onPrev?: () => void; /** Shown only when the next step can really be opened. */ onNext?: () => void }) {
  return <div className="space-y-2" aria-label="שלבי יצירת הקמפיין">
    <div className="flex w-full items-start">
    <div className="w-12 shrink-0">{onPrev && <button type="button" onClick={onPrev} aria-label="לשלב הקודם" className="wa-bare-icon flex h-8 w-full items-center p-0 text-[13px] font-semibold text-foreground justify-start"><ChevronRight className="h-4 w-4 shrink-0" />הקודם</button>}</div>
    <ol className="flex min-w-0 flex-1 items-start">
      {steps.map((label, index) => {
        const complete = done[index] === true;
        const active = index === current;
        const circleTone = complete && active
          ? '!border-success !bg-success !text-success-foreground scale-110'
          : complete
          ? '!border-success !bg-success !text-success-foreground'
          : active
            ? '!border-success !bg-[hsl(var(--inquiry-silver-top))] !text-foreground scale-110'
            : '!border-border !bg-[hsl(var(--inquiry-silver-bottom))] !text-foreground';
        return <li key={label} className="relative flex min-w-0 flex-1 flex-col items-center gap-1">
          {index > 0 && <span aria-hidden className={`pointer-events-none absolute top-[15px] z-0 h-[2px] w-full ${done[index - 1] ? 'bg-success' : 'bg-muted-foreground/40'}`} style={{ insetInlineStart: '-50%' }} />}
          <Button variant="ghost" type="button" onClick={() => onOpen(index)} aria-current={active ? 'step' : undefined} aria-label={`${label}${complete ? ' הושלם' : ''}`}
            className={`relative z-10 flex !h-8 !w-8 !min-h-8 !p-0 !shadow-none !bg-none items-center justify-center !rounded-full !border-2 text-sm font-bold !outline-none !ring-0 !ring-offset-0 focus-visible:!ring-0 disabled:cursor-not-allowed ${circleTone}`}>
            {complete ? <Check className="h-4 w-4" /> : index + 1}
          </Button>
          <span className={`truncate text-[13px] ${active ? 'font-bold text-foreground' : 'text-muted-foreground'}`}>{label}</span>
          {errors[index] ? <span role="alert" className="-mt-1 max-w-full text-center text-[11px] font-semibold leading-tight text-destructive">({errors[index]})</span> : hints[index] && <span className="-mt-1 w-[150%] max-w-[6.5rem] text-center text-[11px] leading-tight text-muted-foreground">({hints[index]})</span>}
        </li>;
      })}
    </ol>
    <div className="w-12 shrink-0">{onNext && <button type="button" onClick={onNext} aria-label="לשלב הבא" className="wa-bare-icon flex h-8 w-full items-center p-0 text-[13px] font-semibold text-foreground justify-end">הבא<ChevronLeft className="h-4 w-4 shrink-0" /></button>}</div>
    </div>
  </div>;
}
