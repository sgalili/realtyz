import { describe, expect, it } from "vitest";
import {
  campaignChannelOf,
  campaignChannelTabs,
  campaignStatusClass,
  filterCampaignRows,
  presentStatusClasses,
} from "./campaignChannels";

const row = (channel: string, status = "sent") => ({ channel, status });

describe("per-channel campaign view", () => {
  it("classifies every requested channel separately", () => {
    expect(campaignChannelOf("facebook")).toBe("facebook");
    expect(campaignChannelOf("instagram")).toBe("instagram");
    expect(campaignChannelOf("ai-call")).toBe("ai-call");
    expect(campaignChannelOf("ivr")).toBe("ivr");
    expect(campaignChannelOf("whatsapp_personal")).toBe("whatsapp-personal");
    expect(campaignChannelOf("whatsapp")).toBe("whatsapp-official");
    expect(campaignChannelOf("youtube")).toBeNull();
  });
  it("hides channels without campaigns and gives a tab only to channels with more than one", () => {
    const tabs = campaignChannelTabs([
      row("facebook"),
      row("facebook"),
      row("instagram"),
      row("whatsapp"),
      row("whatsapp"),
      row("whatsapp"),
    ]);
    expect(tabs.map((tab) => [tab.id, tab.count])).toEqual([
      ["facebook", 2],
      ["whatsapp-official", 3],
    ]);
    expect(campaignChannelTabs([])).toEqual([]);
  });
  it("filters a channel by the existing status classes", () => {
    const rows = [
      row("facebook", "sent"),
      row("facebook", "failed"),
      row("facebook", "publishing"),
      row("instagram", "failed"),
    ];
    expect(filterCampaignRows(rows, "facebook", "all")).toHaveLength(3);
    expect(filterCampaignRows(rows, "facebook", "failed")).toEqual([
      row("facebook", "failed"),
    ]);
    expect(filterCampaignRows(rows, "all", "all")).toHaveLength(4);
    expect(
      presentStatusClasses(filterCampaignRows(rows, "facebook", "all")),
    ).toEqual(["sent", "publishing", "failed"]);
    expect(campaignStatusClass("completed")).toBe("sent");
  });
});
