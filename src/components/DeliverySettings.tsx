import { useState } from 'react';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Button } from '@/components/ui/button';
import { ChevronDown, Timer } from 'lucide-react';
import { Switch } from '@/components/ui/switch';
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '@/components/ui/alert-dialog';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';

type DelayUnit = 'sec' | 'min' | 'hour' | 'day';
const UNIT_LABELS: Record<DelayUnit, string> = { sec: 'שניות', min: 'דקות', hour: 'שעות', day: 'ימים' };

type DeliverySettingsProps = {
  locked?: boolean;
  campaignSettings?: boolean;
  defaultCollapsed?: boolean;
  unframed?: boolean;
  /** Rendered inside an external opener (the send-dock gear): no own header. */
  headless?: boolean;
  hideSummary?: boolean;
  enabled: boolean;
  onEnabledChange: (value: boolean) => void;
  dailyLimit: number;
  onDailyLimitChange: (value: number) => void;
  windowStart: string;
  onWindowStartChange: (value: string) => void;
  windowEnd: string;
  onWindowEndChange: (value: string) => void;
  delayMin: number;
  onDelayMinChange: (value: number) => void;
  delayMax: number;
  onDelayMaxChange: (value: number) => void;
  compact?: boolean;
  testPhone?: string;
  onTestPhoneChange?: (value: string) => void;
  onTestSend?: () => void;
};

export function DeliverySettings({ enabled, campaignSettings = false, locked = false, defaultCollapsed = false, unframed = false, headless = false, hideSummary = false, onEnabledChange, dailyLimit, onDailyLimitChange, windowStart, onWindowStartChange, windowEnd, onWindowEndChange, delayMin, onDelayMinChange, delayMax, onDelayMaxChange, testPhone, onTestPhoneChange, onTestSend }: DeliverySettingsProps) {
  const [expanded, setExpanded] = useState(campaignSettings ? false : headless || !defaultCollapsed);
  const [confirming, setConfirming] = useState(false);
  const [delayUnit, setDelayUnit] = useState<DelayUnit>('min');
  const safeDelay = Math.max(delayMin, Math.min(delayMax, 240));
  return <div className="space-y-3" dir="rtl">
    {(!headless || campaignSettings) && <button type="button" className={`wa-settings-trigger flex w-full items-center justify-between gap-3 py-2 text-sm font-semibold ${unframed ? '' : 'rounded-md border border-border bg-card px-3'}`} aria-expanded={expanded} aria-label={campaignSettings ? "שליחה מדורגת" : "הגדרות שליחה"} onClick={() => setExpanded(open => !open)}>
      <span className="flex items-center gap-2"><span className="sr-only">{enabled ? 'פעיל' : 'כבוי'}</span>{campaignSettings && <Timer aria-hidden className="h-[18px] w-[18px] text-muted-foreground" />}<span>{campaignSettings ? "שליחה מדורגת" : "הגדרות שליחה"}</span><span aria-hidden className={`h-2.5 w-2.5 rounded-full ${enabled ? 'bg-success' : campaignSettings ? 'bg-destructive' : 'bg-muted-foreground/40'}`} /></span>
      <ChevronDown className={`h-4 w-4 transition-transform duration-200 ${expanded ? 'rotate-180' : ''}`} aria-hidden="true" />
    </button>}
    <div className={`grid transition-[grid-template-rows,opacity] duration-200 ease-out ${expanded ? 'grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0'}`}>
      <div className="min-h-0 overflow-hidden">
        <div className="space-y-3 pt-1">
          <div className="flex items-center justify-between gap-3">
            <Label htmlFor="delivery-settings-switch" className="text-sm">{campaignSettings ? 'שליחה מדורגת' : enabled ? 'שליחה מדורגת פעילה' : 'שליחה מדורגת כבויה'}</Label>
            <Switch id="delivery-settings-switch" checked={enabled} disabled={locked} onCheckedChange={() => setConfirming(true)} aria-label="שליחה מדורגת" />
          </div>
          <div className="flex flex-wrap gap-3">
            <div className="space-y-1"><Label className="text-xs">מקסימום יומי</Label><Input disabled={locked || !enabled} type="number" min="1" value={dailyLimit} onChange={(e) => onDailyLimitChange(Number(e.target.value))} className="w-20" /></div>
            <div className={locked ? 'hidden' : 'space-y-1'}><Label className="text-xs">חלון שעות</Label><div className="flex items-center gap-1"><Input disabled={locked || !enabled} type="time" value={windowEnd} onChange={(e) => onWindowEndChange(e.target.value)} className="w-24 [&::-webkit-calendar-picker-indicator]:hidden [&::-webkit-calendar-picker-indicator]:appearance-none" /><span className="text-xs text-muted-foreground">-</span><Input disabled={locked || !enabled} type="time" value={windowStart} onChange={(e) => onWindowStartChange(e.target.value)} className="w-24 [&::-webkit-calendar-picker-indicator]:hidden [&::-webkit-calendar-picker-indicator]:appearance-none" /></div></div>
            <div className="space-y-1"><Label className="text-xs">השהייה אקראית</Label><div className="flex gap-1"><Input disabled={locked || !enabled} type="number" min="1" value={delayMax} onChange={(e) => { const v = Number(e.target.value); onDelayMinChange(v); onDelayMaxChange(v); }} className="w-14" /><Select disabled={locked || !enabled} value={delayUnit} onValueChange={(v) => setDelayUnit(v as DelayUnit)}><SelectTrigger className="w-20 px-2"><SelectValue /></SelectTrigger><SelectContent>{(Object.keys(UNIT_LABELS) as DelayUnit[]).map((u) => <SelectItem key={u} value={u}>{UNIT_LABELS[u]}</SelectItem>)}</SelectContent></Select></div></div>
          </div>
          {!hideSummary && <div className="rounded-md bg-muted/30 p-2 text-xs text-muted-foreground"><span>{locked ? `עד ${dailyLimit} ניסיונות ביום, עד 3 סטורי ו-25 הודעות בכל הניסיון; 2–5 דקות בין שליחות. המכסות נעולות.` : `המערכת תשלח עד ${dailyLimit.toLocaleString()} ביום, רק בין ${windowStart}-${windowEnd}, עם ${delayMin}-${safeDelay} ${UNIT_LABELS[delayUnit]} בין הודעות.`}</span></div>}
        </div>
      </div>
    </div>
    <AlertDialog open={confirming} onOpenChange={setConfirming}>
      <AlertDialogContent dir="rtl">
        <AlertDialogHeader>
          <AlertDialogTitle>{enabled ? 'לכבות את השליחה המדורגת?' : 'להפעיל שליחה מדורגת?'}</AlertDialogTitle>
          <AlertDialogDescription>{enabled ? 'ההודעות יישלחו מיד לכל הנמענים, בלי מגבלה יומית, חלון שעות או השהייה בין הודעות.' : 'ההודעות יישלחו בהדרגה לפי המגבלה היומית, חלון השעות וההשהייה שהגדרת.'}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter className="flex-row justify-between gap-2">
          <AlertDialogCancel className="mt-0">ביטול</AlertDialogCancel>
          <AlertDialogAction onClick={() => onEnabledChange(!enabled)}>אישור</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
    {onTestPhoneChange && <div className="max-w-sm space-y-1"><Label className="text-xs">מספר בדיקה</Label><div className="flex gap-1"><Input value={testPhone ?? ''} onChange={(e) => onTestPhoneChange(e.target.value)} dir="rtl" inputMode="tel" className="text-right" /><Button type="button" variant="outline" size="sm" onClick={onTestSend} className="shrink-0">שלח</Button></div></div>}
  </div>;
}
