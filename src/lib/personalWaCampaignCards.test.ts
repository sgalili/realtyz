import { describe, expect, it } from "vitest";
import {
  countPersonalWaBatches,
  personalWaCampaignCards,
  personalWaSectionCounts,
  type PersonalWaQueueJob,
} from "./personalWaCampaignCards";
import {
  campaignChannelFromSearch,
  campaignChannelListUrl,
  campaignChannelTitle,
  campaignHeaderCounts,
} from "./campaignChannels";

const NOW = Date.parse("2026-12-13T12:00:00Z");
const job = (patch: Partial<PersonalWaQueueJob>): PersonalWaQueueJob => ({
  id: crypto.randomUUID(),
  instanceId: "i1",
  targetRef: "972500000001@c.us",
  target: "דנה",
  status: "pending",
  scheduledFor: "2026-12-13T12:01:00Z",
  createdAt: "2026-12-13T11:59:00Z",
  completedAt: null,
  error: null,
  batch: "b1",
  kind: "contact",
  name: "מבצע",
  body: "שלום",
  providerId: null,
  ...patch,
});

describe("personal WhatsApp campaign cards", () => {
  it("puts a just-queued launch in the queue and moves it to sent when done", () => {
    const queued = personalWaCampaignCards([job({})], [], [], NOW);
    expect(queued[0]).toMatchObject({ status: "queued", section: "queued", total: 1, pending: 1 });
    const sent = personalWaCampaignCards(
      [job({ status: "completed", completedAt: "2026-12-13T12:00:00Z", providerId: "p1" })],
      [
        { providerId: "p1", status: "sent", at: null },
        { providerId: "p1", status: "delivered", at: null },
        { providerId: "p1", status: "read", at: null },
      ],
      [{ chatId: "972500000001@c.us", at: "2026-12-13T12:05:00Z" }],
      NOW,
    );
    expect(sent[0]).toMatchObject({ status: "sent", section: "sent", sent: 1, delivered: 1, read: 1, replied: 1 });
  });
  it("separates scheduled launches, sending, partial failures and cancellations", () => {
    const cards = personalWaCampaignCards(
      [
        job({ batch: "later", scheduledFor: "2026-12-14T09:00:00Z" }),
        job({ batch: "busy", status: "processing" }),
        job({ batch: "mixed", status: "completed", completedAt: "2026-12-13T11:00:00Z", providerId: "ok" }),
        job({ batch: "mixed", status: "failed", error: "noAccount" }),
        job({ batch: "stop", status: "cancelled", targetRef: "972500000009@c.us" }),
      ],
      [],
      [],
      NOW,
    );
    const by = Object.fromEntries(cards.map((card) => [card.batch, card.status]));
    expect(by).toEqual({ later: "scheduled", busy: "sending", mixed: "partial", stop: "cancelled" });
    expect(personalWaSectionCounts(cards)).toEqual({ sent: 2, queued: 1, scheduled: 1 });
  });
  it("never counts a reply before the send or for a group", () => {
    const cards = personalWaCampaignCards(
      [
        job({ status: "completed", completedAt: "2026-12-13T12:00:00Z" }),
        job({ batch: "g", kind: "group", targetRef: "1-2@g.us", status: "completed", completedAt: "2026-12-13T12:00:00Z" }),
      ],
      [],
      [
        { chatId: "972500000001@c.us", at: "2026-12-13T11:00:00Z" },
        { chatId: "1-2@g.us", at: "2026-12-13T12:10:00Z" },
      ],
      NOW,
    );
    expect(cards.every((card) => card.replied === 0)).toBe(true);
  });
  it("counts distinct launches", () => {
    expect(countPersonalWaBatches([{ payload: { wa_batch: "a" } }, { payload: { wa_batch: "a" } }, { payload: { wa_batch: "b" } }, { payload: null }])).toBe(2);
  });
});

describe("campaign header", () => {
  it("adds personal WhatsApp launches to the total and to their channel", () => {
    const totals = campaignHeaderCounts(
      [{ channel: "facebook" }, { channel: "facebook" }, { channel: "whatsapp" }],
      [{ wa_batch: "a" }, { wa_batch: "a" }, { wa_batch: "b" }],
      (rows) => rows.length,
    );
    expect(totals.total).toBe(5);
    expect(totals.channels).toMatchObject({ facebook: 2, "whatsapp-official": 1, "whatsapp-personal": 2, ivr: 0 });
  });
  it("names the channel and links to its list", () => {
    const personal = campaignChannelFromSearch(new URLSearchParams("channel=whatsapp&tab=broadcast"));
    expect(campaignChannelTitle(personal)).toBe("קמפיינים בוואטסאפ שלי");
    expect(campaignChannelTitle(campaignChannelFromSearch(new URLSearchParams("channel=whatsapp&wa=official")))).toBe("קמפיינים בוואטסאפ של ריטה");
    expect(campaignChannelTitle(campaignChannelFromSearch(new URLSearchParams("tab=published&feed=facebook")))).toBe("קמפיינים בפייסבוק");
    expect(campaignChannelTitle(null)).toBe("קמפיינים");
    expect(campaignChannelListUrl(personal)).toBe("/campaigns?channel=whatsapp&wa=personal&view=campaigns");
    expect(campaignChannelListUrl("instagram")).toBe("/campaigns?tab=published&feed=instagram");
    expect(campaignChannelListUrl(null)).toBe("/campaigns?tab=published");
  });
});

describe("chat cards for one contact", () => {
  it("merges sent launches to the same contact into one card, newest first", () => {
    const job = (id: string, at: string) => ({ id, instanceId: "i", targetRef: "972500000001@c.us", target: "דנה", status: "completed", scheduledFor: at, createdAt: at, completedAt: at, error: null, batch: `b${id}`, kind: "contact", name: null, body: `הודעה ${id}`, providerId: `p${id}` });
    const cards = personalWaCampaignCards([job("1", "2026-12-13T10:00:00Z"), job("2", "2026-12-13T11:00:00Z")], [], []);
    expect(cards).toHaveLength(1);
    expect(cards[0]!.messages!.map((message) => message.body)).toEqual(["הודעה 2", "הודעה 1"]);
    expect(cards[0]!.messages![0]!.messageId).toBe("p2");
  });
});
