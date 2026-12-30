import type { ReactNode } from 'react';
import { Loader2, Mic, MicOff, PhoneOff, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import ritaAvatar from '@/assets/rita-avatar.jpg';

const credits = (value: number) => value.toLocaleString('he-IL', { maximumFractionDigits: 2 });

/** Short inline approval before any action that costs credits: what, how much, one green button. */
export function RitaCostConfirm({ icon, title, detail, pricePerMinute, actionLabel, busy, disabled, onConfirm, onCancel }: {
  icon?: ReactNode; title: string; detail?: ReactNode; pricePerMinute: number | null | undefined;
  actionLabel: string; busy?: boolean; disabled?: boolean; onConfirm: () => void; onCancel: () => void;
}) {
  return (
    <div dir="rtl" role="group" aria-label={title} className="space-y-2 rounded-xl border border-border bg-card px-2.5 py-2 text-xs shadow-sm animate-in fade-in slide-in-from-bottom-1">
      {/* Top: what and how much, in full lines; below: one wide green button. Narrow panels never squeeze the text. */}
      <div className="flex items-start gap-2">
        {icon && <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary">{icon}</span>}
        <span className="min-w-0 flex-1 leading-snug">
          <span className="block font-semibold text-foreground">{title}</span>
          <span className="block text-muted-foreground">{pricePerMinute == null ? 'טוען מחיר…' : `${credits(pricePerMinute)} קרדיטים לדקה`}{detail ? <>. {detail}</> : null}</span>
        </span>
        <button type="button" onClick={onCancel} disabled={busy} aria-label="ביטול" className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-muted-foreground hover:bg-muted"><X className="h-3.5 w-3.5" /></button>
      </div>
      <Button type="button" size="sm" disabled={busy || disabled || pricePerMinute == null} onClick={onConfirm} className="btn-green-3d h-9 w-full rounded-full text-sm font-bold">
        {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : actionLabel}
      </Button>
    </div>
  );
}

/** Credits used so far, as a short number with ק׳ to its left (two decimals at most, none when whole). */
export function CreditsMeter({ value, className }: { value: number; className?: string }) {
  return <span dir="ltr" className={cn('shrink-0 tabular-nums font-semibold', className)} aria-label={`${credits(value)} קרדיטים`}>ק׳ {credits(value)}</span>;
}

/** The running in-app voice call, styled like a live call (not a recording): a breathing orb, who talks, time, credits, mute and end. */
export function RitaVoiceLiveBar({ state, speaking, muted, seconds, pricePerMinute, onMute, onEnd }: {
  state: 'connecting' | 'live' | 'ending'; speaking: boolean; muted?: boolean; seconds: number; pricePerMinute?: number | null;
  onMute?: () => void; onEnd: () => void;
}) {
  const clock = `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
  const live = state === 'live';
  return (
    <div dir="rtl" role="status" aria-live="polite" className="flex w-full min-w-0 max-w-full items-center gap-1.5 overflow-hidden rounded-full border border-border bg-card py-1.5 pe-1.5 ps-2 text-xs text-foreground shadow-sm">
      {/* Rita's photo; a soft green ring pulses only while she speaks. */}
      <span className="relative flex h-8 w-8 shrink-0 items-center justify-center">
        {live && speaking && <span className="absolute inset-0 rounded-full bg-social-whatsapp/40 animate-ping" />}
        <img src={ritaAvatar} alt="ריטה" className={cn('relative h-8 w-8 rounded-full object-cover ring-2 transition-all duration-300', live && speaking ? 'ring-social-whatsapp' : 'ring-transparent')} />
      </span>
      <span className="min-w-0 flex-1 truncate font-semibold text-foreground">{state === 'connecting' ? 'מתחברת…' : state === 'ending' ? 'מסיימת…' : speaking ? 'מדברת' : muted ? 'מושתק' : 'מקשיבה'}</span>
      {live && <span className="shrink-0 tabular-nums text-muted-foreground">{clock}</span>}
      {live && pricePerMinute != null && <CreditsMeter value={(seconds * pricePerMinute) / 60} className="text-rita-semi" />}
      {live && onMute && (
        <button type="button" onClick={onMute} aria-label={muted ? 'ביטול השתקה' : 'השתקת המיקרופון'} aria-pressed={!!muted}
          className={cn('flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-border', muted ? 'bg-foreground text-background' : 'bg-card text-foreground hover:bg-muted')}>
          {muted ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
        </button>
      )}
      <button type="button" onClick={onEnd} disabled={state === 'ending'} aria-label="סיום השיחה הקולית" title="סיום"
        className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-destructive text-destructive-foreground hover:bg-destructive/90 disabled:opacity-60">
        <PhoneOff className="h-4 w-4" />
      </button>
    </div>
  );
}
