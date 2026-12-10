import { describe, expect, it } from "vitest";
import {
  canDisconnectSecondaryAccount,
  isPersonalWaAccountUsable,
  PERSONAL_WA_ADDITIONAL_DAILY_ILS,
  PERSONAL_WA_ADDITIONAL_MONTHLY_ILS,
  planPersonalWaAccountTargets,
  type PersonalWaAccount,
} from "./personalWhatsAppAccounts";

const account = (overrides: Partial<PersonalWaAccount> = {}): PersonalWaAccount => ({
  id: "account-1",
  instanceId: "123456",
  phone: "972501234567",
  status: "connected",
  secondary: true,
  paidUntil: "2027-01-10T00:00:00.000Z",
  renewalCancelled: false,
  ...overrides,
});

describe("additional personal WhatsApp accounts", () => {
  it("keeps the additional monthly price at 59 ILS and shows the 30 day equivalent", () => {
    expect(PERSONAL_WA_ADDITIONAL_MONTHLY_ILS).toBe(59);
    expect(PERSONAL_WA_ADDITIONAL_DAILY_ILS).toBeCloseTo(59 / 30, 8);
  });

  it("requires a paid active period for a secondary account", () => {
    const now = new Date("2026-12-10T00:00:00.000Z");
    expect(isPersonalWaAccountUsable(account(), now)).toBe(true);
    expect(
      isPersonalWaAccountUsable(
        account({ paidUntil: "2026-12-09T23:59:59.000Z" }),
        now,
      ),
    ).toBe(false);
  });

  it("does not give a secondary account a trial when no payment exists", () => {
    expect(isPersonalWaAccountUsable(account({ paidUntil: null }))).toBe(false);
  });

  it("allows disconnection only for secondary accounts", () => {
    expect(canDisconnectSecondaryAccount(account())).toBe(true);
    expect(canDisconnectSecondaryAccount(account({ secondary: false }))).toBe(false);
  });

  it("keeps each target with one account only", () => {
    const result = planPersonalWaAccountTargets([
      { accountId: "a", targetIds: ["group-a", "shared"] },
      { accountId: "b", targetIds: ["shared", "group-b"] },
    ]);
    expect(result.plans).toEqual([
      { accountId: "a", targetIds: ["group-a", "shared"] },
      { accountId: "b", targetIds: ["group-b"] },
    ]);
    expect(result.duplicateTargetIds).toEqual(["shared"]);
  });
});
