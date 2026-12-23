import { RitaAutomationIcon } from '@/components/RitaAutomationIcon';
import { Bot, Plus } from 'lucide-react';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { AutomationAvatar } from '@/components/AutomationAvatar';
import { ActivityModeCubes } from '@/components/campaigns/ActivityModeCubes';
import { activityChoiceToTreatment, treatmentToActivityChoice } from '@/lib/activityMode';
import { MONITORING_TREATMENTS, type MonitoringTreatment } from '@/lib/monitoringPresentation';
import { cn } from '@/lib/utils';

/**
 * A monitor's own automation, like the client card's Rita button: alert only is a light gray robot with a plus;
 * semi automatic shows the chosen identity's photo (square, in the shared automation frame) with an orange robot in the corner, automatic a green one.
 */
export function MonitorAutomationButton({ value, onChange, className }: { value: MonitoringTreatment; onChange: (value: MonitoringTreatment) => void; className?: string }) {
  const choice = treatmentToActivityChoice(value);
  const off = choice.mode === 'alert';
  return (
    <Popover>
      <PopoverTrigger asChild>
        <button type="button" aria-label={`אוטומציה: ${MONITORING_TREATMENTS[value]}`} title={MONITORING_TREATMENTS[value]} onClick={(e) => e.stopPropagation()} className={cn('relative inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-md hover:bg-muted', className)}>
          {off
            ? <RitaAutomationIcon mode="off" size={28} />
            : <AutomationAvatar mode={choice.mode} who={choice.identity === 'rita' ? 'rita' : 'self'} size={32} />}
          {off
            ? <Plus aria-hidden className="absolute right-0.5 top-0.5 h-3.5 w-3.5 text-[#94a3b8]" strokeWidth={3} />
            : <Bot aria-hidden className={cn('absolute right-0 top-0 h-3.5 w-3.5', choice.mode === 'auto' ? 'text-[#16a34a]' : 'text-[#f97316]')} strokeWidth={2.6} />}
        </button>
      </PopoverTrigger>
      <PopoverContent dir="rtl" align="end" className="w-[min(22rem,calc(100vw-2rem))] p-3" onClick={(e) => e.stopPropagation()}>
        <ActivityModeCubes compact label="אוטומציה לניטור הזה" value={choice} onChange={(next) => onChange(activityChoiceToTreatment(next))} />
      </PopoverContent>
    </Popover>
  );
}
