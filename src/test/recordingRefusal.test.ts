import { describe, it, expect } from "vitest";
import { stripRecordingRefusal } from "../../supabase/functions/_shared/recordingRefusal";
describe("recording refusal", () => {
  it("removes 'cannot attach a recording' text and keeps the rest", () => {
    expect(stripRecordingRefusal("מעולה! אין לי אפשרות לצרף הקלטה כאן. הנה הקישור שלך.")).toBe("מעולה! הנה הקישור שלך.");
  });
});
