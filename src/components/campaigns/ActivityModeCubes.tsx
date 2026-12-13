import { Bell, Bot, PencilLine, UserRound } from "lucide-react";
import { Button } from "@/components/ui/button";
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
 * A chosen cube lights up in its own gradient and stays lit:
 * alert is a soft gray (an "off" state), self is blue, copilot orange, autopilot green.
 */
const SELECTED: Record<ActivityMode, string> = {
  alert:
    "border-slate-300 bg-gradient-to-br from-slate-100 to-slate-200 text-slate-800 hover:from-slate-100 hover:to-slate-200",
  self: "border-sky-500 bg-gradient-to-br from-sky-500 to-blue-600 text-white hover:from-sky-500 hover:to-blue-600",
  copilot:
    "border-orange-500 bg-gradient-to-br from-amber-400 to-orange-500 text-white hover:from-amber-400 hover:to-orange-500",
  autopilot:
    "border-emerald-600 bg-gradient-to-br from-emerald-500 to-green-600 text-white hover:from-emerald-500 hover:to-green-600",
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
          <Button
            key={mode}
            type="button"
            role="radio"
            aria-checked={selected}
            disabled={disabled}
            variant="outline"
            data-mode={mode}
            className={cn(
              "h-auto min-w-0 flex-col gap-1 whitespace-normal px-2 text-center transition-colors",
              compact ? "min-h-[4.5rem] py-2" : "min-h-24 py-4",
              selected && cn("shadow-sm", SELECTED[mode]),
            )}
            onClick={() => onChange(mode)}
          >
            <Icon className={compact ? "!h-5 !w-5" : "!h-6 !w-6"} aria-hidden />
            <span
              className={cn("font-semibold", compact ? "text-base" : "text-lg")}
            >
              {ACTIVITY_MODE_LABELS[mode]}
            </span>
            <span
              className={cn(
                "text-xs font-normal",
                selected && mode !== "alert"
                  ? "text-white/85"
                  : "text-muted-foreground",
              )}
            >
              {ACTIVITY_MODE_HINTS[mode]}
            </span>
          </Button>
        );
      })}
    </div>
  );
}
