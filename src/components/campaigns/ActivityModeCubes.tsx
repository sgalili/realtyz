import { Bell, Bot, PencilLine, UserRound } from "lucide-react";
import { cn } from "@/lib/utils";
import {
  ACTIVITY_MODE_HINTS,
  ACTIVITY_MODE_LABELS,
  ACTIVITY_MODE_ORDER,
  type ActivityMode,
} from "@/lib/activityMode";

const ICONS = {
  self: UserRound,
  alert: Bell,
  autopilot: Bot,
  copilot: PencilLine,
} as const;

/**
 * Idle cubes carry a border in their own color; a chosen cube is filled solid
 * in that color: alert black, self blue, copilot orange, autopilot green.
 */
const IDLE: Record<ActivityMode, string> = {
  alert: "border-slate-900 bg-background text-foreground hover:bg-slate-50",
  self: "border-blue-600 bg-background text-foreground hover:bg-blue-50",
  copilot: "border-orange-500 bg-background text-foreground hover:bg-orange-50",
  autopilot: "border-green-600 bg-background text-foreground hover:bg-green-50",
};

const SELECTED: Record<ActivityMode, string> = {
  alert: "border-slate-900 bg-slate-900 text-white",
  self: "border-blue-600 bg-blue-600 text-white",
  copilot: "border-orange-500 bg-orange-500 text-white",
  autopilot: "border-green-600 bg-green-600 text-white",
};

/** The only control for "המשך ואופן הפעילות": four cubes, no dropdowns. */
export function ActivityModeCubes({
  value,
  onChange,
  disabled = false,
  label = "אופן הפעילות",
  compact = false,
}: {
  value: ActivityMode | null;
  onChange: (mode: ActivityMode) => void;
  disabled?: boolean;
  label?: string;
  compact?: boolean;
}) {
  return (
    <div
      className="grid grid-cols-2 gap-2"
      role="radiogroup"
      aria-label={label}
      dir="rtl"
    >
      {ACTIVITY_MODE_ORDER.map((mode) => {
        const Icon = ICONS[mode];
        const selected = value === mode;
        return (
          <button
            key={mode}
            type="button"
            role="radio"
            aria-checked={selected}
            disabled={disabled}
            data-mode={mode}
            className={cn(
              "flex h-auto min-w-0 flex-col items-center justify-center gap-1 whitespace-normal rounded-xl border-2 px-2 text-center transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-50",
              compact ? "min-h-[4.5rem] py-2" : "min-h-24 py-4",
              selected ? cn("shadow-sm", SELECTED[mode]) : IDLE[mode],
            )}
            onClick={() => onChange(mode)}
          >
            <Icon className={compact ? "h-5 w-5" : "h-6 w-6"} aria-hidden />
            <span
              className={cn("font-semibold", compact ? "text-base" : "text-lg")}
            >
              {ACTIVITY_MODE_LABELS[mode]}
            </span>
            <span
              className={cn(
                "text-xs font-normal",
                selected ? "text-white/85" : "text-muted-foreground",
              )}
            >
              {ACTIVITY_MODE_HINTS[mode]}
            </span>
          </button>
        );
      })}
    </div>
  );
}
