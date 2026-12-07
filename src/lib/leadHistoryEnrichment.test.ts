import { describe, expect, it } from "vitest";
import { extractLeadHistoryEnrichments, type LeadHistorySource } from "./leadHistoryEnrichment";

const source = (content: string, overrides: Partial<LeadHistorySource> = {}): LeadHistorySource => ({
  id: "source-1",
  type: "message",
  label: "הודעת WhatsApp",
  channel: "whatsapp",
  content,
  clientStatement: true,
  ...overrides,
});

describe("explicit lead history enrichment", () => {
  it("never overwrites an existing manual or imported field", () => {
    const result = extractLeadHistoryEnrichments({
      city: "תל אביב",
      preferences: { budget_max: 2_000_000 },
      sources: [source("עיר מגורים: הרצליה\nתקציב מקסימום: 4000000")],
    });
    expect(result.candidates).toEqual([]);
    expect(result.preservedFields).toEqual(expect.arrayContaining(["city", "budget_max"]));
  });

  it("extracts explicit residence and search fields with their exact source", () => {
    const result = extractLeadHistoryEnrichments({
      sources: [source("עיר מגורים: הרצליה\nכתובת מגורים: רחוב ויצמן 12\nאזורי חיפוש: הרצליה הירוקה\nתקציב מקסימום: 3.4 מיליון ₪")],
    });
    expect(result.candidates).toEqual(expect.arrayContaining([
      expect.objectContaining({ fieldKey: "city", value: "הרצליה", sourceId: "source-1" }),
      expect.objectContaining({ fieldKey: "address", value: "רחוב ויצמן 12" }),
      expect.objectContaining({ fieldKey: "search_areas", value: "הרצליה הירוקה" }),
      expect.objectContaining({ fieldKey: "budget_max", value: 3_400_000 }),
    ]));
  });

  it("does not turn a desired search city into a residence city", () => {
    const result = extractLeadHistoryEnrichments({
      sources: [source("מחפשת דירת 4 חדרים בהרצליה הירוקה")],
    });
    expect(result.candidates.some((item) => item.fieldKey === "city")).toBe(false);
    expect(result.candidates).toEqual(expect.arrayContaining([
      expect.objectContaining({ fieldKey: "rooms", value: 4 }),
      expect.objectContaining({ fieldKey: "requirements", value: "דירת 4 חדרים בהרצליה הירוקה" }),
    ]));
  });

  it("ignores unknown, speculative and interrogative budget text", () => {
    const result = extractLeadHistoryEnrichments({
      sources: [source("תקציב: טרם ידוע\nמה התקציב שלך?"), source("ייתכן שהתקציב 3 מיליון", { id: "source-2" })],
    });
    expect(result.candidates).toEqual([]);
    expect(result.conflicts).toEqual([]);
  });

  it("extracts a stated maximum budget and minimum rooms from explicit requirements", () => {
    const result = extractLeadHistoryEnrichments({
      sources: [source("דרישות חובה: דירה חדשה; לפחות 3 חדרים; עד 3.4 מיליון ₪", { type: "import", label: "תיעוד ייבוא" })],
    });
    expect(result.candidates).toEqual(expect.arrayContaining([
      expect.objectContaining({ fieldKey: "rooms_min", value: 3 }),
      expect.objectContaining({ fieldKey: "budget_max", value: 3_400_000 }),
    ]));
  });

  it("leaves conflicting explicit values empty and returns them for manual review", () => {
    const result = extractLeadHistoryEnrichments({
      sources: [
        source("עיר מגורים: הרצליה", { id: "one" }),
        source("עיר מגורים: רעננה", { id: "two" }),
      ],
    });
    expect(result.candidates).toEqual([]);
    expect(result.conflicts).toEqual([
      expect.objectContaining({ fieldKey: "city", values: ["הרצליה", "רעננה"] }),
    ]);
  });

  it("does not classify a generic city or address as a residence", () => {
    const result = extractLeadHistoryEnrichments({
      sources: [source("עיר: הרצליה\nכתובת: הפעמונית 12")],
    });
    expect(result.candidates).toEqual([]);
  });

  it("uses the explicit upper end of a budget range and skips an ambiguous room range", () => {
    const result = extractLeadHistoryEnrichments({
      sources: [source("תקציב: 2-3 מיליון ₪\nמספר חדרים: 3-4 חדרים")],
    });
    expect(result.candidates).toEqual([
      expect.objectContaining({ fieldKey: "budget_max", value: 3_000_000 }),
    ]);
  });

  it("accepts a direct residence statement only for a known city and a client statement", () => {
    const result = extractLeadHistoryEnrichments({
      knownCities: ["הרצליה", "תל אביב"],
      sources: [source("אני גרה בהרצליה כבר חמש שנים")],
    });
    expect(result.candidates).toContainEqual(expect.objectContaining({ fieldKey: "city", value: "הרצליה" }));

    const brokerStatement = extractLeadHistoryEnrichments({
      knownCities: ["הרצליה"],
      sources: [source("אני גר בהרצליה", { clientStatement: false })],
    });
    expect(brokerStatement.candidates).toEqual([]);
  });
});
