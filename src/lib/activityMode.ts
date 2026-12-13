import type { CampaignFollowup } from "./campaignFollowup";
import {
  MONITORING_TREATMENTS,
  type MonitoringTreatment,
} from "./monitoringPresentation";

/**
 * One shared choice for "המשך ואופן הפעילות": four cubes everywhere.
 * Storage stays on the existing columns (mode + identity), so no migration is
 * needed: each cube maps to one fixed pair and every legacy pair maps back.
 */
export type ActivityMode = MonitoringTreatment;
export const ACTIVITY_MODE_ORDER: readonly ActivityMode[] = [
  "self",
  "alert",
  "autopilot",
  "copilot",
];
export const ACTIVITY_MODE_LABELS: Record<ActivityMode, string> =
  MONITORING_TREATMENTS;
export const ACTIVITY_MODE_HINTS: Record<ActivityMode, string> = {
  self: "תשובה ישירה שלי",
  alert: "לטיפול ידני",
  autopilot: "מענה אוטומטי של ריטה",
  copilot: "טיוטה לאישור שלי",
};

export function followupToActivityMode(value: CampaignFollowup): ActivityMode {
  if (value.mode === "off") return "alert";
  if (value.mode === "semi") return "copilot";
  return value.identity === "self" ? "self" : "autopilot";
}

export function activityModeToFollowup(mode: ActivityMode): CampaignFollowup {
  switch (mode) {
    case "alert":
      return { mode: "off", identity: "self" };
    case "self":
      return { mode: "autopilot", identity: "self" };
    case "copilot":
      return { mode: "semi", identity: "self" };
    case "autopilot":
      return { mode: "autopilot", identity: "rita" };
  }
}

type ReplyChoice = {
  mode: "notify" | "copilot" | "autopilot";
  identity: "self" | "rita";
};

export function replySettingsToActivityMode(value: ReplyChoice): ActivityMode {
  if (value.mode === "notify") return "alert";
  if (value.mode === "copilot") return "copilot";
  return value.identity === "self" ? "self" : "autopilot";
}

export function activityModeToReplySettings(
  mode: ActivityMode,
  current: ReplyChoice,
): ReplyChoice {
  switch (mode) {
    case "alert":
      return { mode: "notify", identity: current.identity };
    case "self":
      return { mode: "autopilot", identity: "self" };
    case "copilot":
      return { mode: "copilot", identity: current.identity };
    case "autopilot":
      return { mode: "autopilot", identity: "rita" };
  }
}
