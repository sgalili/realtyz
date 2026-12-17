import type { ReactNode } from 'react';
import { AudioLines, Loader2, PhoneOff, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

const credits = (value: number) => value.toLocaleString('he-IL', { maximumFractionDigits: 2 });

/** Short inline approval before any action that costs credits: what, how much, one green button. */
export function RitaCostConfirm({ icon, title, detail, pricePerMinute, actionLabel, busy, disabled, onConfirm, onCancel }: {
  icon: ReactNode; title: string; detail?: ReactNode; pricePerMinute: number | null | undefined;
  actionLabel: string; busy?: boolean; disabled?: boolean; onConfirm: () => void; onCancel: () => void;
}) {
  return (
    <div dir="rtl" role="group" aria-label={title} className="flex items-center gap-2 rounded-xl border border-border bg-card px-2.5 py-2 text-xs shadow-sm animate-in fade-in slide-in-from-bottom-1">
      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary">{icon}</span>
      <span className="min-w-0 flex-1 leading-snug">
        <span className="block font-semibold text-foreground">{title}</span>
        <span className="block text-muted-foreground">{pricePerMinute == null ? 'טוען מחיר…' : `${credits(pricePerMinute)} קרדיטים לדקה`}</span>
        {detail && <span className="block text-muted-foreground">{detail}</span>}
      </span>
      <Button type="button" size="sm" disabled={busy || disabled || pricePerMinute == null} onClick={onConfirm} className="btn-green-3d h-8 shrink-0 rounded-full px-3 text-xs font-bold">
        {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : actionLabel}
      </Button>
      <button type="button" onClick={onCancel} disabled={busy} aria-label="ביטול" className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-muted-foreground hover:bg-muted"><X className="h-3.5 w-3.5" /></button>
    </div>
  );
}

/** The running in-app voice conversation: who is talking, elapsed time and one button to end. */
export function RitaVoiceLiveBar({ state, speaking, seconds, onEnd }: { state: 'connecting' | 'live' | 'ending'; speaking: boolean; seconds: number; onEnd: () => void }) {
  const clock = `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
  return (
    <div dir="rtl" role="status" aria-live="polite" className="flex items-center gap-2 rounded-xl border border-primary/30 bg-primary/5 px-2.5 py-2 text-xs">
      <span className={cn('flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground', state === 'live' && speaking && 'animate-pulse')}><AudioLines className="h-4 w-4" /></span>
      <span className="min-w-0 flex-1 font-semibold">{state === 'connecting' ? 'מתחברת לריטה…' : state === 'ending' ? 'מסיימת…' : speaking ? 'ריטה מדברת' : 'ריטה מקשיבה'}</span>
      {state === 'live' && <span className="tabular-nums text-muted-foreground">{clock}</span>}
      <Button type="button" size="sm" onClick={onEnd} disabled={state === 'ending'} className="h-8 shrink-0 gap-1 rounded-full bg-destructive px-3 text-xs text-destructive-foreground hover:bg-destructive/90" aria-label="סיום השיחה הקולית"><PhoneOff className="h-3.5 w-3.5" />סיום</Button>
    </div>
  );
}
