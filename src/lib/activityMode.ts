import type { CampaignFollowup } from "./campaignFollowup";
import type { MonitoringTreatment } from "./monitoringPresentation";

/**
 * One shared choice for "המשך ואופן הפעילות": three cubes (alert, semi, auto)
 * and, only for semi and auto, who answers ("בשמי" or "בשם ריטה").
 * Storage stays on the existing columns (mode + identity), so no migration is needed.
 */
export type ActivityMode = "alert" | "semi" | "auto";
export type ActivityIdentity = "self" | "rita";
export type ActivityChoice = { mode: ActivityMode; identity: ActivityIdentity };

export const ACTIVITY_MODE_ORDER: readonly ActivityMode[] = ["alert", "semi", "auto"];
export const ACTIVITY_MODE_LABELS: Record<ActivityMode, string> = {
  alert: "התראה בלבד",
  semi: "חצי אוטומט",
  auto: "אוטומטי",
};
export const ACTIVITY_MODE_HINTS: Record<ActivityMode, string> = {
  alert: "לטיפול ידני",
  semi: "טיוטה לאישור שלי",
  auto: "מענה אוטומטי",
};
export const ACTIVITY_IDENTITY_LABELS: Record<ActivityIdentity, string> = {
  self: "בשמי",
  rita: "בשם ריטה",
};

/** Name of a full choice, e.g. "חצי אוטומט בשם ריטה". */
export function activityChoiceLabel(value: ActivityChoice): string {
  if (value.mode === "alert") return ACTIVITY_MODE_LABELS.alert;
  return `${ACTIVITY_MODE_LABELS[value.mode]} ${ACTIVITY_IDENTITY_LABELS[value.identity]}`;
}

export function followupToActivityChoice(value: CampaignFollowup): ActivityChoice {
  const mode: ActivityMode = value.mode === "off" ? "alert" : value.mode === "semi" ? "semi" : "auto";
  return { mode, identity: value.identity };
}

export function activityChoiceToFollowup(value: ActivityChoice): CampaignFollowup {
  const mode = value.mode === "alert" ? "off" : value.mode === "semi" ? "semi" : "autopilot";
  return { mode, identity: value.identity };
}

type ReplyChoice = {
  mode: "notify" | "copilot" | "autopilot";
  identity: "self" | "rita";
};

export function replySettingsToActivityChoice(value: ReplyChoice): ActivityChoice {
  const mode: ActivityMode = value.mode === "notify" ? "alert" : value.mode === "copilot" ? "semi" : "auto";
  return { mode, identity: value.identity };
}

export function activityChoiceToReplySettings(value: ActivityChoice): ReplyChoice {
  const mode = value.mode === "alert" ? "notify" : value.mode === "semi" ? "copilot" : "autopilot";
  return { mode, identity: value.identity };
}

/** Monitoring keeps its stored treatment names; each maps to one choice and back. */
export function treatmentToActivityChoice(value: MonitoringTreatment): ActivityChoice {
  switch (value) {
    case "alert": return { mode: "alert", identity: "self" };
    case "copilot": return { mode: "semi", identity: "self" };
    case "copilot_rita": return { mode: "semi", identity: "rita" };
    case "self": return { mode: "auto", identity: "self" };
    case "autopilot": return { mode: "auto", identity: "rita" };
  }
}

export function activityChoiceToTreatment(value: ActivityChoice): MonitoringTreatment {
  if (value.mode === "alert") return "alert";
  if (value.mode === "semi") return value.identity === "rita" ? "copilot_rita" : "copilot";
  return value.identity === "rita" ? "autopilot" : "self";
}
