import { describe, it, expect } from "vitest";
import { evaluateMonitorRule, mayOfferWhatsApp, messengerOpener } from "../../supabase/functions/_shared/fbMonitor";

const rule = { id: "r", keywords: ["דירה"], cities: ["תל אביב"], deal_type: "sale" as const, budget_min: 2_000_000, budget_max: 4_000_000 };

describe("fb monitoring", () => {
  it("matches a buyer in area and budget and goes private first", () => {
    const d = evaluateMonitorRule(rule, "מחפשים לקנות דירה בתל אביב עד 3.5 מיליון");
    expect(d.action).toBe("messenger");
  });
  it("skips out-of-budget, other city and sellers/brokers", () => {
    expect(evaluateMonitorRule(rule, "לקנות דירה בתל אביב עד 6 מיליון").matched).toBe(false);
    expect(evaluateMonitorRule(rule, "לקנות דירה בחיפה").matched).toBe(false);
    expect(evaluateMonitorRule(rule, "דירה למכירה בתל אביב").action).toBe("skip");
    expect(evaluateMonitorRule(rule, "מחפש דירה בתל אביב בלי מתווכים").action).toBe("skip");
  });
  it("replies publicly only when allowed and the author asked a question", () => {
    const q = "מישהו מכיר דירה לקנות בתל אביב?";
    expect(evaluateMonitorRule(rule, q).action).toBe("messenger");
    expect(evaluateMonitorRule({ ...rule, allow_public_reply: true }, q).action).toBe("public_reply");
  });
  it("offers WhatsApp only after enough exchanges", () => {
    expect(mayOfferWhatsApp(2, 3)).toBe(false);
    expect(mayOfferWhatsApp(3, 3)).toBe(true);
  });
  it("opener defaults to masculine", () => {
    expect(messengerOpener("דנה", "female")).toContain("מחפשת");
    expect(messengerOpener("דן", null)).toContain("מחפש ");
  });
  it('detects buy intent without matching a rental request', () => {
    expect(evaluateMonitorRule({id:'b',keywords:['דירה'],intent:'buy'},'מחפש לקנות דירה').matched).toBe(true);
    expect(evaluateMonitorRule({id:'b',keywords:['דירה'],intent:'buy'},'מחפש לשכור דירה').matched).toBe(false);
  });
  it('detects rent intent independently', () => {
    expect(evaluateMonitorRule({id:'r',keywords:['דירה'],intent:'rent'},'מחפשת לשכור דירה').matched).toBe(true);
    expect(evaluateMonitorRule({id:'r',keywords:['דירה'],intent:'rent'},'לקנות דירה').matched).toBe(false);
  });
  it('finds private sellers but never automatically approaches them', () => {
    const d=evaluateMonitorRule({id:'s',keywords:['דירה'],intent:'sell_private'},'דירה למכירה ללא תיווך');
    expect(d.matched).toBe(true); expect(d.action).toBe('skip');
  });
  it('requires a recommendation request', () => {
    expect(evaluateMonitorRule({id:'q',keywords:['מתווך'],intent:'recommendation'},'מבקש המלצה על מתווך').matched).toBe(true);
    expect(evaluateMonitorRule({id:'q',keywords:['מתווך'],intent:'recommendation'},'אני מתווך').matched).toBe(false);
  });
});

import { monitoredGroupIds, groupIdFromUrl } from "../../supabase/functions/_shared/fbMonitor";
describe("fb monitoring group scope", () => {
  it("defaults to connected groups, appends or replaces with extras", () => {
    expect([...monitoredGroupIds("connected", ["a", "b"], ["c"])]).toEqual(["a", "b"]);
    expect([...monitoredGroupIds("append", ["a"], ["c", "d"])]).toEqual(["a", "c", "d"]);
    expect([...monitoredGroupIds("replace", ["a"], ["c"])]).toEqual(["c"]);
    expect([...monitoredGroupIds("replace", ["a"], [])]).toEqual(["a"]);
  });
  it("reads the group id from a post link", () => {
    expect(groupIdFromUrl("https://www.facebook.com/groups/12345/posts/9")).toBe("12345");
  });
});
