import { describe, expect, it } from "vitest";
import {
  ACTIVITY_MODE_LABELS,
  ACTIVITY_MODE_ORDER,
  activityChoiceLabel,
  activityChoiceToFollowup,
  activityChoiceToReplySettings,
  activityChoiceToTreatment,
  followupToActivityChoice,
  replySettingsToActivityChoice,
  treatmentToActivityChoice,
  type ActivityChoice,
} from "./activityMode";

const CHOICES: ActivityChoice[] = [
  { mode: "semi", identity: "self" },
  { mode: "semi", identity: "rita" },
  { mode: "auto", identity: "self" },
  { mode: "auto", identity: "rita" },
];

describe("activity mode", () => {
  it("has three modes in order", () => {
    expect(ACTIVITY_MODE_ORDER.map((mode) => ACTIVITY_MODE_LABELS[mode])).toEqual(["התראה בלבד", "חצי אוטומט", "אוטומטי"]);
  });

  it("round trips every choice through each storage", () => {
    for (const choice of CHOICES) {
      expect(followupToActivityChoice(activityChoiceToFollowup(choice))).toEqual(choice);
      expect(replySettingsToActivityChoice(activityChoiceToReplySettings(choice))).toEqual(choice);
      expect(treatmentToActivityChoice(activityChoiceToTreatment(choice))).toEqual(choice);
    }
    expect(activityChoiceToFollowup({ mode: "alert", identity: "rita" }).mode).toBe("off");
    expect(activityChoiceToTreatment({ mode: "alert", identity: "rita" })).toBe("alert");
  });

  it("names a full choice", () => {
    expect(activityChoiceLabel({ mode: "semi", identity: "rita" })).toBe("חצי אוטומט בשם ריטה");
    expect(activityChoiceLabel({ mode: "alert", identity: "rita" })).toBe("התראה בלבד");
  });
});
