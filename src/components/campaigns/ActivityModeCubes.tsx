import { Bell, Bot, PencilLine } from "lucide-react";
import { cn } from "@/lib/utils";
import type { ReactNode } from "react";
import { IdentityAvatar } from "./IdentityAvatar";
import {
  ACTIVITY_IDENTITY_LABELS,
  ACTIVITY_MODE_HINTS,
  ACTIVITY_MODE_LABELS,
  ACTIVITY_MODE_ORDER,
  type ActivityChoice,
  type ActivityIdentity,
  type ActivityMode,
} from "@/lib/activityMode";

const ICONS = { alert: Bell, semi: PencilLine, auto: Bot } as const;

/**
 * Idle cubes are white with a border in their own color; a chosen cube is
 * filled solid in that color with white text. Colors are inline so no shared
 * button skin (for example the silver WhatsApp campaign buttons) can override them.
 */
const COLOR: Record<ActivityMode, string> = {
  alert: "#0f172a",
  semi: "#f97316",
  auto: "#16a34a",
};

/** "התראה בלבד" is an off state, so its chosen fill is a light gray with dark text. */
const FILL: Record<ActivityMode, string> = { ...COLOR, alert: "#e2e8f0" };
const LIGHT_FILL: Record<ActivityMode, boolean> = { alert: true, semi: false, auto: false };
const IDENTITIES: readonly ActivityIdentity[] = ["self", "rita"];

/** The only control for "המשך ואופן הפעילות": three cubes, then "בשמי / בשם ריטה" for semi and auto. No dropdowns. */
export function ActivityModeCubes({
  value,
  onChange,
  disabled = false,
  label = "אופן הפעילות",
  compact = false,
  selfOffer,
  modes = ACTIVITY_MODE_ORDER,
}: {
  value: ActivityChoice | null;
  onChange: (value: ActivityChoice) => void;
  disabled?: boolean;
  label?: string;
  compact?: boolean;
  /** Set while the personal WhatsApp is not connected: "בשמי" is locked and this connect offer shows under the names. */
  selfOffer?: ReactNode;
  /** Which cubes to show, for a setting that has no semi step (for example a single nudge that is on or off). */
  modes?: readonly ActivityMode[];
}) {
  // "In my name" needs the personal WhatsApp; until it is connected Rita answers in her name and selfOffer invites to connect.
  const personalOff = !!selfOffer;
  const identity: ActivityIdentity = personalOff ? "rita" : value?.identity ?? "self";
  return (
    <div className="space-y-2" dir="rtl">
    <div
      className="grid gap-2"
      style={{ gridTemplateColumns: `repeat(${modes.length}, minmax(0, 1fr))` }}
      role="radiogroup"
      aria-label={label}
      dir="rtl"
    >
      {modes.map((mode) => {
        const Icon = ICONS[mode];
        const selected = value?.mode === mode;
        return (
          <button
            key={mode}
            type="button"
            role="radio"
            aria-checked={selected}
            disabled={disabled}
            data-mode={mode}
            className={cn(
              "flex h-auto min-w-0 flex-col items-center justify-start gap-1 whitespace-normal rounded-xl px-2 text-center transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-50",
              compact ? "min-h-[4.5rem] py-2" : "min-h-24 py-4",
              selected ? "border-2 shadow-sm" : "border-[1.5px] shadow-[0_1px_3px_rgba(15,23,42,0.12)] hover:-translate-y-px hover:shadow-md active:translate-y-0",
            )}
            style={{
              // Unchosen cubes stay clearly tappable: a real border, a soft shadow and the full icon color; the chosen one is filled.
              borderColor: selected ? COLOR[mode] : `${COLOR[mode]}99`,
              backgroundColor: selected ? FILL[mode] : "#ffffff",
              backgroundImage: "none",
              color: selected
                ? LIGHT_FILL[mode]
                  ? "#0f172a"
                  : "#ffffff"
                : "#1e293b",
            }}
            onClick={() => onChange({ mode, identity })}
          >
            {/* Fixed-height slot so the three icons sit on one line at the top, whatever the text below. */}
            <span className={cn("flex shrink-0 items-center justify-center", compact ? "h-7" : "h-8")} aria-hidden>
              {mode === "auto" ? (
                // Auto answers in the chosen name: that photo, in a thin frame (green when chosen, gray otherwise) 2px away from it.
                <span
                  className="flex rounded-full bg-white p-[2px]"
                  style={{ border: `1.5px solid ${selected ? COLOR.auto : "#94a3b8"}` }}
                >
                  <IdentityAvatar who={identity} className={cn("shrink-0 rounded-full object-cover", compact ? "h-5 w-5" : "h-6 w-6")} />
                </span>
              ) : (
                <Icon
                  className={compact ? "h-5 w-5" : "h-6 w-6"}
                  style={selected ? undefined : { color: COLOR[mode] }}
                />
              )}
            </span>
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
                      : "#64748b",
              }}
            >
              {ACTIVITY_MODE_HINTS[mode]}
            </span>
          </button>
        );
      })}
    </div>
    {value && value.mode !== "alert" && (
      <div
        role="radiogroup"
        aria-label="בשם מי נשלחות התשובות"
        className="grid grid-cols-2 gap-1 rounded-xl bg-muted p-1"
      >
        {IDENTITIES.map((who) => {
          const chosen = identity === who;
          return (
            <button
              key={who}
              type="button"
              role="radio"
              aria-checked={chosen}
              disabled={disabled || (personalOff && who === "self")}
              data-identity={who}
              className={cn(
                "flex h-11 min-w-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-lg px-1 text-base font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-50",
                chosen ? "shadow-sm" : "hover:opacity-90",
              )}
              style={{
                backgroundColor: chosen ? "#ffffff" : "transparent",
                backgroundImage: "none",
                color: chosen ? COLOR[value.mode] : "#64748b",
              }}
              onClick={() => onChange({ mode: value.mode, identity: who })}
            >
              <IdentityAvatar who={who} />
              {ACTIVITY_IDENTITY_LABELS[who]}
            </button>
          );
        })}
      </div>
    )}
    {value && value.mode !== "alert" && selfOffer && <div className="flex justify-center">{selfOffer}</div>}
    </div>
  );
}
