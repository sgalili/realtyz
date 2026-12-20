import { cleanup, render, screen, fireEvent, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, describe, expect, it, vi } from "vitest";
import { personalWaCampaignCards } from "@/lib/personalWaCampaignCards";

const cards = personalWaCampaignCards(
  [
    { id: "1", instanceId: "i", targetRef: "972500000001@c.us", target: "דנה", status: "completed", scheduledFor: "2026-12-13T10:00:00Z", createdAt: "2026-12-13T10:00:00Z", completedAt: "2026-12-13T10:01:00Z", error: null, batch: "sent-batch", kind: "contact", name: "מבצע חנוכה", body: "שלום", providerId: "p" },
    { id: "2", instanceId: "i", targetRef: "1-2@g.us", target: "קבוצת נדלן", status: "pending", scheduledFor: new Date(Date.now() + 60_000).toISOString(), createdAt: "2026-12-13T11:00:00Z", completedAt: null, error: null, batch: "new-batch", kind: "group", name: "הייייי", body: "הייייי", providerId: null },
  ],
  [{ providerId: "p", status: "read", at: null }],
  [],
);
vi.mock("@tanstack/react-start", () => ({
  useServerFn: (fn: { name?: string }) =>
    fn === undefined ? vi.fn() : vi.fn(async () => (String(fn).includes("cancel") ? { cancelled: 1 } : cards)),
}));
vi.mock("@/lib/personalWhatsAppCampaign.functions", () => ({
  getPersonalWaCampaignCards: "read",
  cancelPersonalWaBatch: "cancel",
  hidePersonalWaBatches: "hide",
  setPersonalWaBatchFollowup: "followup",
  getPersonalWaContactDetails: undefined,
  getPersonalWaGroupDetails: undefined,
}));
vi.mock("@/lib/campaignReplies.functions", () => ({ listCampaignDrafts: undefined, syncMyCampaignReplies: undefined, listCampaignReplies: undefined, approveCampaignReply: undefined, dismissCampaignReply: undefined }));
vi.mock("@/lib/personalWhatsAppAccounts.functions", () => ({ getPersonalWaAccounts: undefined }));
vi.mock("@tanstack/react-router", () => ({ Link: () => null }));
vi.mock("@/components/social/MonitorAutomationButton", () => ({ MonitorAutomationButton: () => null }));
vi.mock("@/lib/router-compat", () => ({ useNavigate: () => vi.fn() }));

import { PersonalWaCampaignList } from "./PersonalWaCampaignList";

afterEach(cleanup);

describe("personal WhatsApp campaigns view", () => {
  it("opens on the just-sent campaign in its live section with real counters", async () => {
    render(
      <QueryClientProvider client={new QueryClient()}>
        <PersonalWaCampaignList workspace="00000000-0000-0000-0000-000000000001" highlight="new-batch" onNewCampaign={() => {}} />
      </QueryClientProvider>,
    );
    await waitFor(() => expect(screen.getByText("הייייי", { selector: "h3" })).toBeTruthy());
    expect(screen.getByRole("tab", { selected: true }).textContent).toBe("1 בתור");
    expect(screen.getByText("בתור", { selector: "span" })).toBeTruthy();
    fireEvent.click(screen.getByRole("tab", { name: "1 נשלחו" }));
    // One contact: titled by the contact, a single live receipt and the message count, no counters.
    expect(screen.getByText("דנה", { selector: "h3" })).toBeTruthy();
    expect(screen.getByLabelText("נקרא")).toBeTruthy();
    expect(screen.queryByText("הודעה אחת")).toBeNull();
    expect(screen.queryByLabelText("נקראו 1")).toBeNull();
  });
});
