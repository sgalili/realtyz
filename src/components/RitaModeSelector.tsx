import { RITA_MODES, RITA_MODE_HINT, RITA_MODE_LABEL, type RitaMode } from '@/lib/ritaMode';
import { cn } from '@/lib/utils';

/** Three-state Rita control (off / semi-auto / autopilot) used wherever Rita is switched on or off. */
export function RitaModeSelector({ value, onChange, disabled, className, size = 'md', label = 'מצב ריטה', showCurrent = false, hints }: { value: RitaMode; onChange: (mode: RitaMode) => void; disabled?: boolean; className?: string; size?: 'sm' | 'md' | 'lg'; label?: string; showCurrent?: boolean; hints?: Record<RitaMode, string> }) {
  const activeHints = hints ?? RITA_MODE_HINT;
  return <div dir="rtl" className={cn('inline-flex flex-col gap-2', className)}>
    {showCurrent && <p className="text-center text-base font-semibold">מצב נוכחי: {RITA_MODE_LABEL[value]}</p>}
    <div role="radiogroup" aria-label={label} className="flex w-full rounded-lg border border-border bg-muted/40 p-0.5">
      {RITA_MODES.map(mode => {
        const active = value === mode;
        const activeClass = mode === 'off' ? 'bg-muted text-muted-foreground' : mode === 'autopilot' ? 'bg-success text-success-foreground' : 'bg-rita-semi text-rita-semi-foreground';
        return <button key={mode} type="button" role="radio" aria-checked={active} disabled={disabled} title={RITA_MODE_HINT[mode]} onClick={() => { if (!active) onChange(mode); }}
          className={cn('rounded-md px-2.5 font-medium transition-colors disabled:opacity-50', size === 'sm' ? 'h-7 text-xs' : size === 'lg' ? 'h-10 text-base' : 'h-8 text-sm',
            active ? activeClass : 'bg-background text-rita-idle hover:text-foreground')}>
          {RITA_MODE_LABEL[mode]}
        </button>;
      })}
    </div>
    {hints ? <div className="grid grid-cols-3 gap-2" aria-label="הסברי מצבי מענה">{RITA_MODES.map(mode => <p key={mode} className="text-center text-base leading-6 text-muted-foreground">{activeHints[mode]}</p>)}</div> : <p aria-live="polite" className={cn('text-center text-muted-foreground', size === 'sm' ? 'text-xs' : size === 'lg' ? 'text-base' : 'text-sm')}>{activeHints[value]}</p>}
  </div>;
}
