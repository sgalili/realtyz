import { describe, expect, it } from "vitest";
import {
  ACTIVITY_MODE_LABELS,
  ACTIVITY_MODE_ORDER,
  activityModeToFollowup,
  activityModeToReplySettings,
  followupToActivityMode,
  replySettingsToActivityMode,
} from "./activityMode";
import { campaignFollowupSchema } from "./campaignFollowup";

describe("activity mode cubes", () => {
  it("offers exactly the four requested choices in order", () => {
    expect(
      ACTIVITY_MODE_ORDER.map((mode) => ACTIVITY_MODE_LABELS[mode]),
    ).toEqual(["התראה בלבד", "מענה בשמי", "חצי אוטומט", "טייס אוטומטי"]);
  });
  it("round trips every cube through the stored campaign follow-up columns", () => {
    for (const mode of ACTIVITY_MODE_ORDER) {
      const stored = activityModeToFollowup(mode);
      expect(campaignFollowupSchema.safeParse(stored).success).toBe(true);
      expect(followupToActivityMode(stored)).toBe(mode);
    }
  });
  it("maps legacy stored pairs onto a cube", () => {
    expect(followupToActivityMode({ mode: "off", identity: "rita" })).toBe(
      "alert",
    );
    expect(followupToActivityMode({ mode: "semi", identity: "rita" })).toBe(
      "copilot",
    );
  });
  it("round trips personal reply settings and keeps identity where the cube does not set it", () => {
    for (const mode of ACTIVITY_MODE_ORDER)
      expect(
        replySettingsToActivityMode(
          activityModeToReplySettings(mode, {
            mode: "notify",
            identity: "rita",
          }),
        ),
      ).toBe(mode);
    expect(
      activityModeToReplySettings("alert", {
        mode: "autopilot",
        identity: "rita",
      }),
    ).toEqual({ mode: "notify", identity: "rita" });
  });
});
