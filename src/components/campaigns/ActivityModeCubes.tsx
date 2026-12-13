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
 * Idle cubes are white with a border in their own color; a chosen cube is
 * filled solid in that color with white text. Colors are inline so no shared
 * button skin (for example the silver WhatsApp campaign buttons) can override them.
 */
const COLOR: Record<ActivityMode, string> = {
  alert: "#0f172a",
  self: "#2563eb",
  copilot: "#f97316",
  autopilot: "#16a34a",
};

/** "התראה בלבד" is an off state, so its chosen fill is a light gray with dark text. */
const FILL: Record<ActivityMode, string> = { ...COLOR, alert: "#e2e8f0" };
const LIGHT_FILL: Record<ActivityMode, boolean> = {
  alert: true,
  self: false,
  copilot: false,
  autopilot: false,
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
              "flex h-auto min-w-0 flex-col items-center justify-center gap-1 whitespace-normal rounded-xl px-2 text-center transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-50",
              compact ? "min-h-[4.5rem] py-2" : "min-h-24 py-4",
              selected ? "border-2 shadow-sm" : "border hover:opacity-90",
            )}
            style={{
              // Off cubes keep only a faint hint of their color; the chosen one is filled.
              borderColor: selected ? COLOR[mode] : `${COLOR[mode]}40`,
              backgroundColor: selected ? FILL[mode] : "#ffffff",
              backgroundImage: "none",
              color: selected
                ? LIGHT_FILL[mode]
                  ? "#0f172a"
                  : "#ffffff"
                : "#64748b",
            }}
            onClick={() => onChange(mode)}
          >
            <Icon
              className={compact ? "h-5 w-5" : "h-6 w-6"}
              style={selected ? undefined : { color: COLOR[mode], opacity: 0.45 }}
              aria-hidden
            />
            <span
              className={cn("font-semibold", compact ? "text-base" : "text-lg")}
            >
              {ACTIVITY_MODE_LABELS[mode]}
            </span>
            <span
              className="text-xs font-normal"
              style={{
                color:
                  selected && !LIGHT_FILL[mode]
                    ? "rgba(255,255,255,0.9)"
                    : selected
                      ? "#475569"
                      : "#94a3b8",
              }}
            >
              {ACTIVITY_MODE_HINTS[mode]}
            </span>
          </button>
        );
      })}
    </div>
  );
}
