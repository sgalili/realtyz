import { RITA_MODES, RITA_MODE_HINT, RITA_MODE_LABEL, type RitaMode } from '@/lib/ritaMode';
import { cn } from '@/lib/utils';

/** Three-state Rita control (off / semi-auto / autopilot) used wherever Rita is switched on or off. */
export function RitaModeSelector({ value, onChange, disabled, className, size = 'md', label = 'מצב ריטה' }: { value: RitaMode; onChange: (mode: RitaMode) => void; disabled?: boolean; className?: string; size?: 'sm' | 'md'; label?: string }) {
  return <div role="radiogroup" aria-label={label} dir="rtl" className={cn('inline-flex rounded-lg border border-border bg-muted/40 p-0.5', className)}>
    {RITA_MODES.map(mode => {
      const active = value === mode;
      return <button key={mode} type="button" role="radio" aria-checked={active} disabled={disabled} title={RITA_MODE_HINT[mode]} onClick={() => { if (!active) onChange(mode); }}
        className={cn('rounded-md px-2.5 font-medium transition-colors disabled:opacity-50', size === 'sm' ? 'h-7 text-xs' : 'h-8 text-sm',
          mode === 'off' ? cn('bg-black text-white hover:text-slate-200', !active && 'text-slate-300 opacity-70') : active ? mode === 'autopilot' ? 'bg-success text-success-foreground' : 'bg-orange-500 text-white' : 'text-muted-foreground hover:text-foreground')}>
        {RITA_MODE_LABEL[mode]}
      </button>;
    })}
  </div>;
}
