export const ENRICHMENT_FIELD_LABELS = {
  city: "עיר מגורים",
  address: "כתובת מגורים",
  desired_city: "עיר חיפוש",
  search_areas: "אזורי חיפוש",
  neighborhood: "שכונה מועדפת",
  budget_max: "תקציב מקסימלי",
  budget_range: "טווח תקציב",
  rooms: "מספר חדרים",
  rooms_min: "מינימום חדרים",
  property_type: "סוג נכס",
  requirements: "דרישות והעדפות",
  sqm_min: "שטח מינימלי",
  move_in_date: "תאריך כניסה",
} as const;

export type EnrichmentFieldKey = keyof typeof ENRICHMENT_FIELD_LABELS;
export type EnrichmentValue = string | number;

export interface LeadHistorySource {
  id: string;
  type: "message" | "chat" | "activity" | "note" | "import";
  label: string;
  channel?: string | null;
  content: string;
  createdAt?: string | null;
  clientStatement?: boolean;
}

export interface EnrichmentCandidate {
  fieldKey: EnrichmentFieldKey;
  value: EnrichmentValue;
  sourceType: LeadHistorySource["type"];
  sourceLabel: string;
  sourceId: string;
  sourceChannel?: string | null;
  sourceAt?: string | null;
  evidence: string;
}

export interface EnrichmentConflict {
  fieldKey: EnrichmentFieldKey;
  values: EnrichmentValue[];
  sources: Array<Pick<EnrichmentCandidate, "sourceLabel" | "sourceId" | "evidence">>;
}

export interface LeadHistoryExtractionResult {
  candidates: EnrichmentCandidate[];
  conflicts: EnrichmentConflict[];
  preservedFields: EnrichmentFieldKey[];
}

interface ExtractionInput {
  city?: string | null;
  address?: string | null;
  preferences?: Record<string, unknown> | null;
  sources: LeadHistorySource[];
  knownCities?: readonly string[];
}

const LABELS: Array<{ pattern: string; field: EnrichmentFieldKey }> = [
  { pattern: "עיר\\s+מגורים", field: "city" },
  { pattern: "כתובת\\s+מגורים", field: "address" },
  { pattern: "עיר\\s+חיפוש|עיר\\s+מבוקשת|עיר\\s+לחיפוש", field: "desired_city" },
  { pattern: "אזורי\\s+חיפוש|אזורי\\s+עניין|אזור\\s+מועדף|אזור\\s+מבוקש", field: "search_areas" },
  { pattern: "שכונה\\s+מועדפת|שכונת\\s+חיפוש|שכונה", field: "neighborhood" },
  { pattern: "תקציב\\s+מקסימום|תקציב\\s+מקסימלי|תקרת\\s+תקציב|תקציב", field: "budget_max" },
  { pattern: "טווח\\s+תקציב", field: "budget_range" },
  { pattern: "מספר\\s+חדרים|חדרים", field: "rooms" },
  { pattern: "מינימום\\s+חדרים|חדרים\\s+מינימום", field: "rooms_min" },
  { pattern: "סוג\\s+נכס|סוג\\s+הנכס", field: "property_type" },
  { pattern: "דרישות\\s+חובה|דרישות\\s+נכס|דרישות|העדפות\\s+נכס|העדפות", field: "requirements" },
  { pattern: "שטח\\s+מינימלי|שטח\\s+מינימום", field: "sqm_min" },
  { pattern: "תאריך\\s+כניסה|מועד\\s+כניסה", field: "move_in_date" },
];

const VAGUE_VALUE = /^(?:לא\b|אין\b|טרם\b|ייתכן\b|ככל\s+הנראה\b|לא\s+ידוע|לא\s+צוין|לא\s+הופיע|לא\s+נמסר|לא\s+ברור)/;
const SEARCH_STATEMENT = /(?:מחפש|מחפשת|מחפשים)\s+([^.\n]{5,350})/g;

function cleanText(value: string): string {
  return value.replace(/^[:\s]+/, "").replace(/\s+/g, " ").trim();
}

function usableText(value: string): string | null {
  const cleaned = cleanText(value).replace(/[.;,\s]+$/, "").trim();
  if (cleaned.length < 2 || cleaned.length > 500 || VAGUE_VALUE.test(cleaned)) return null;
  return cleaned;
}

function normalizeValue(value: EnrichmentValue): string {
  return typeof value === "number" ? String(value) : cleanText(value).toLocaleLowerCase("he");
}

function isEmpty(value: unknown): boolean {
  return value === null || value === undefined || (typeof value === "string" && value.trim() === "");
}

function candidateFrom(
  fieldKey: EnrichmentFieldKey,
  value: EnrichmentValue,
  source: LeadHistorySource,
  evidence: string,
): EnrichmentCandidate {
  return {
    fieldKey,
    value,
    sourceType: source.type,
    sourceLabel: source.label,
    sourceId: source.id,
    sourceChannel: source.channel ?? null,
    sourceAt: source.createdAt ?? null,
    evidence: cleanText(evidence).slice(0, 1200),
  };
}

function parseNumber(value: string): number | null {
  const normalized = value.replace(/,/g, "").match(/\d+(?:\.\d+)?/)?.[0];
  if (!normalized) return null;
  const parsed = Number(normalized);
  return Number.isFinite(parsed) ? parsed : null;
}

function parseBudget(value: string): number | null {
  const matches = [...value.replace(/,/g, "").matchAll(/(\d+(?:\.\d+)?)\s*(מיליון|אלף)?/g)];
  if (!matches.length) return null;
  const sharedUnit = matches.length > 1 ? matches[matches.length - 1]?.[2] : undefined;
  const amounts = matches.flatMap((match) => {
    const base = Number(match[1]);
    if (!Number.isFinite(base)) return [];
    const unit = match[2] ?? sharedUnit;
    if (unit === "מיליון") return [Math.round(base * 1_000_000)];
    if (unit === "אלף") return [Math.round(base * 1_000)];
    const plain = Math.round(base);
    return plain >= 10_000 ? [plain] : [];
  });
  return amounts.length ? Math.max(...amounts) : null;
}

function parseRooms(value: string): number | null {
  const match = value.match(/(\d+(?:\.\d+)?)\s*(?:חדרים|חד׳|חד')?/);
  if (!match?.[1]) return null;
  const rooms = Number(match[1]);
  return rooms >= 1 && rooms <= 20 ? rooms : null;
}

function addLabeledValue(
  field: EnrichmentFieldKey,
  rawValue: string,
  source: LeadHistorySource,
  evidence: string,
  add: (candidate: EnrichmentCandidate) => void,
) {
  const usable = usableText(rawValue);
  if (!usable) return;

  if (field === "budget_max") {
    const budget = parseBudget(usable);
    if (budget !== null) add(candidateFrom(field, budget, source, evidence));
    return;
  }
  if (field === "rooms") {
    if (/ללא\s+מינימום|גמיש|\d\s*[-–]\s*\d/.test(usable)) return;
    const rooms = parseRooms(usable);
    if (rooms !== null) {
      add(candidateFrom(/לפחות|מינימום/.test(usable) ? "rooms_min" : "rooms", rooms, source, evidence));
    }
    return;
  }
  if (field === "rooms_min") {
    const rooms = parseRooms(usable);
    if (rooms !== null) add(candidateFrom(field, rooms, source, evidence));
    return;
  }
  if (field === "sqm_min") {
    const sqm = parseNumber(usable);
    if (sqm !== null && sqm >= 10 && sqm <= 10_000) add(candidateFrom(field, sqm, source, evidence));
    return;
  }
  add(candidateFrom(field, usable, source, evidence));

  if (field === "requirements" && /לפחות\s+\d+(?:\.\d+)?\s+חדרים/.test(usable)) {
    const rooms = parseRooms(usable.match(/לפחות\s+(\d+(?:\.\d+)?)\s+חדרים/)?.[1] ?? "");
    if (rooms !== null) add(candidateFrom("rooms_min", rooms, source, evidence));
  }
  if (field === "requirements" && /עד\s+\d/.test(usable)) {
    const budget = parseBudget(usable.match(/עד\s+(\d[\d,.]*\s*(?:מיליון|אלף)?)/)?.[1] ?? "");
    if (budget !== null) add(candidateFrom("budget_max", budget, source, evidence));
  }
}

function extractFromSource(source: LeadHistorySource, knownCities: readonly string[], add: (candidate: EnrichmentCandidate) => void) {
  const lines = source.content.split(/\n+/);
  for (const line of lines) {
    for (const { pattern, field } of LABELS) {
      const expression = new RegExp(`^\\s*(?:${pattern})\\s*:\\s*(.+)$`, "u");
      const match = line.match(expression);
      if (match?.[1]) {
        addLabeledValue(field, match[1], source, line, add);
        break;
      }
    }
  }

  if (source.clientStatement) {
    const address = source.content.match(/(?:אני\s+)?(?:גר|גרה|מתגורר|מתגוררת)\s+(ברחוב\s+[^.\n,]{2,100})/);
    if (address?.[1]) add(candidateFrom("address", cleanText(address[1]), source, address[0]));

    const residence = source.content.match(/(?:אני\s+)?(?:גר|גרה|מתגורר|מתגוררת)\s+ב([^.,\n]{2,60})/);
    if (residence?.[1]) {
      const place = cleanText(residence[1]);
      const city = knownCities.find((item) => place === item || place.startsWith(`${item} `));
      if (city) add(candidateFrom("city", city, source, residence[0]));
    }
  }

  for (const match of source.content.matchAll(SEARCH_STATEMENT)) {
    const statement = match[1] ? cleanText(match[1]) : "";
    if (!statement || !/דירה|נכס|בית|חדרים|להשקעה|למגורים|להשכרה|לקנייה|לרכישה/.test(statement)) continue;
    const evidence = match[0];
    add(candidateFrom("requirements", statement, source, evidence));

    const rooms = statement.match(/דירת?\s+(\d+(?:\.\d+)?)\s+חדרים/);
    if (rooms?.[1]) add(candidateFrom("rooms", Number(rooms[1]), source, evidence));

    const budget = statement.match(/עד\s+(\d[\d,.]*\s*(?:מיליון|אלף)?)/);
    if (budget?.[1]) {
      const parsed = parseBudget(budget[1]);
      if (parsed !== null) add(candidateFrom("budget_max", parsed, source, evidence));
    }
  }
}

export function extractLeadHistoryEnrichments(input: ExtractionInput): LeadHistoryExtractionResult {
  const all: EnrichmentCandidate[] = [];
  const preserved = new Set<EnrichmentFieldKey>();
  const add = (candidate: EnrichmentCandidate) => {
    const current = candidate.fieldKey === "city"
      ? input.city
      : candidate.fieldKey === "address"
        ? input.address
        : input.preferences?.[candidate.fieldKey];
    if (!isEmpty(current)) preserved.add(candidate.fieldKey);
    else all.push(candidate);
  };

  for (const source of input.sources) {
    if (source.content.trim()) extractFromSource(source, input.knownCities ?? [], add);
  }

  const groups = new Map<EnrichmentFieldKey, EnrichmentCandidate[]>();
  for (const candidate of all) {
    const group = groups.get(candidate.fieldKey) ?? [];
    group.push(candidate);
    groups.set(candidate.fieldKey, group);
  }

  const candidates: EnrichmentCandidate[] = [];
  const conflicts: EnrichmentConflict[] = [];
  for (const [fieldKey, group] of groups) {
    const byValue = new Map<string, EnrichmentCandidate>();
    for (const candidate of group) {
      const key = normalizeValue(candidate.value);
      if (!byValue.has(key)) byValue.set(key, candidate);
    }
    if (byValue.size === 1) {
      candidates.push(group[group.length - 1]!);
    } else {
      conflicts.push({
        fieldKey,
        values: [...byValue.values()].map((candidate) => candidate.value),
        sources: group.map(({ sourceLabel, sourceId, evidence }) => ({ sourceLabel, sourceId, evidence })),
      });
    }
  }

  return { candidates, conflicts, preservedFields: [...preserved] };
}
