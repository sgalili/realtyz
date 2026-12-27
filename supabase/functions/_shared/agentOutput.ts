/**
 * Agent output guard.
 *
 * The model sometimes emits its structured action envelope (or a fenced
 * ```json block) mixed into prose instead of returning clean JSON. Those blobs
 * must NEVER reach the web chat or WhatsApp. This module:
 *
 *   1. extracts every action envelope from raw model output (fenced or inline),
 *   2. hard-strips any leftover JSON / code block from the user-facing text,
 *   3. builds a clean Hebrew summary report of what was executed server-side.
 */

const HEB_FALLBACK = "סיימתי, הכל מעודכן.";

/** Walk the string and return every balanced top-level {...} / [...] blob. */
function jsonBlobs(text: string): { raw: string; value: unknown }[] {
  const out: { raw: string; value: unknown }[] = [];
  const s = String(text ?? "");
  for (let i = 0; i < s.length; i++) {
    const open = s[i];
    if (open !== "{" && open !== "[") continue;
    const close = open === "{" ? "}" : "]";
    let depth = 0;
    let inStr = false;
    let esc = false;
    for (let j = i; j < s.length; j++) {
      const c = s[j];
      if (inStr) {
        if (esc) esc = false;
        else if (c === "\\") esc = true;
        else if (c === '"') inStr = false;
        continue;
      }
      if (c === '"') { inStr = true; continue; }
      if (c === open) depth++;
      else if (c === close) {
        depth--;
        if (depth === 0) {
          const raw = s.slice(i, j + 1);
          try {
            out.push({ raw, value: JSON.parse(raw) });
          } catch { /* not JSON — ignore */ }
          i = j;
          break;
        }
      }
    }
  }
  return out;
}

function isAction(v: unknown): boolean {
  return !!v && typeof v === "object" && !Array.isArray(v) &&
    typeof (v as Record<string, unknown>).kind === "string";
}

export type ExtractedEnvelope = {
  /** All CRM actions found anywhere in the output. */
  actions: Record<string, unknown>[];
  /** Human text the model meant for the owner (envelope `content` or prose). */
  content: string;
};

/**
 * Pull action envelopes out of raw model output, even when they are wrapped in
 * prose or code fences. Returns the actions plus the cleaned human text.
 */
export function extractActionEnvelopes(raw: string): ExtractedEnvelope {
  const text = String(raw ?? "");
  const actions: Record<string, unknown>[] = [];
  const contents: string[] = [];
  let residual = text;

  for (const blob of jsonBlobs(text)) {
    const v = blob.value as any;
    let matched = false;
    if (Array.isArray(v) && v.length && v.every(isAction)) {
      actions.push(...v);
      matched = true;
    } else if (v && typeof v === "object") {
      if (Array.isArray(v.actions) && v.actions.some(isAction)) {
        actions.push(...v.actions.filter(isAction));
        matched = true;
      } else if (isAction(v)) {
        actions.push(v);
        matched = true;
      }
      if (matched && typeof v.content === "string" && v.content.trim()) {
        contents.push(v.content.trim());
      }
    }
    if (matched) residual = residual.replace(blob.raw, " ");
  }

  const prose = stripRawJson(residual);
  const content = contents.join("\n").trim() || prose;
  return { actions, content };
}

/**
 * Hard guard: remove any code fence, JSON blob or internal action schema from
 * text that is about to be shown to a human.
 */
/** Rita marks a question she is not sure about for the TORAFF team: [[לצוות: ...]]. Never shown to the person. */
export const TEAM_QUESTION_RE = /\[\[לצוות:\s*([^\]]+)\]\]/g;
export function extractTeamQuestions(raw: string | null | undefined): string[] {
  return [...String(raw ?? "").matchAll(TEAM_QUESTION_RE)].map((m) => m[1].trim()).filter(Boolean);
}

/** The model's own thinking in English must never reach a person: from a reasoning marker on, everything is dropped,
 *  and any line that is plain English prose (5 words or more, no Hebrew, no link) is dropped too. */
const LEAK_MARKER_RE = /\b(Wait,|Let me\b|I should\b|I need to\b|the model\b|in the context\b|the user (wants|asked|said)\b|As an AI\b)/i;
export function stripModelLeak(raw: string): string {
  const lines = String(raw ?? "").split("\n");
  const cut = lines.findIndex((l) => LEAK_MARKER_RE.test(l));
  const kept = (cut >= 0 ? lines.slice(0, cut) : lines)
    .filter((l) => !(/[A-Za-z]{2,}(\s+[A-Za-z'’,.:;!?-]+){4,}/.test(l) && !/[\u0590-\u05FF]/.test(l) && !/https?:\/\//.test(l)));
  const out = kept.join("\n").trim();
  // Only a broken fragment left before the leak: nothing is better than half a sentence.
  return cut >= 0 && out.length < 80 ? "" : out;
}

export function stripRawJson(raw: string | null | undefined): string {
  let text = String(raw ?? "").replace(TEAM_QUESTION_RE, " ");
  // Fenced blocks: drop them entirely when the body looks like JSON/code.
  text = text.replace(/```[a-zA-Z]*\s*([\s\S]*?)```/g, (_m, inner) => {
    const body = String(inner).trim();
    return /^[[{]/.test(body) || /"(kind|actions|type|query)"\s*:/.test(body) ? " " : body;
  });
  text = text.replace(/^```[a-zA-Z]*\s*/i, "").replace(/```$/g, "");
  // Bare JSON blobs left in prose.
  for (const blob of jsonBlobs(text)) {
    if (/"(kind|actions|lead_id|listing_id|query|type)"\s*:/.test(blob.raw) || /^[[{]\s*[[{]?/.test(blob.raw)) {
      text = text.replace(blob.raw, " ");
    }
  }
  // Leftover schema fragments / escaped newlines.
  text = text.replace(/"\s*(kind|actions|lead_id|listing_id)\s*"\s*:\s*/gi, " ");
  text = text.replace(/\\r\\n|\\n/g, "\n").replace(/\\"/g, '"');
  text = stripModelLeak(text);
  return text
    .split("\n")
    .map((l) => l.replace(/[ \t]+$/g, "").replace(/^[ \t]+/, ""))
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .replace(/[ \t]{2,}/g, " ")
    .trim();
}

/** True when the text still contains raw JSON / code that a human must not see. */
export function looksLikeRawPayload(text: string): boolean {
  const s = String(text ?? "");
  if (/```/.test(s)) return true;
  return /"(kind|actions)"\s*:/.test(s);
}

export type ExecResult = { kind: string; ok: boolean; error?: string; id?: string; report?: unknown };

/** What Rita says she did, in her own voice: [one, many (n = count)]. */
const KIND_PHRASES: Record<string, [string, (n: number) => string]> = {
  create_contact: ["הוספתי את איש הקשר", (n) => `הוספתי ${n} אנשי קשר`],
  update_contact: ["עדכנתי את כרטיס הלקוח", (n) => `עדכנתי ${n} כרטיסי לקוחות`],
  delete_contact: ["מחקתי את איש הקשר", (n) => `מחקתי ${n} אנשי קשר`],
  merge_contacts: ["איחדתי את הכרטיסים", () => "איחדתי את הכרטיסים"],
  create_property: ["הוספתי את הנכס", (n) => `הוספתי ${n} נכסים`],
  update_property: ["עדכנתי את הנכס", (n) => `עדכנתי ${n} נכסים`],
  delete_property: ["מחקתי את הנכס", (n) => `מחקתי ${n} נכסים`],
  create_note: ["שמרתי את ההערה", (n) => `שמרתי ${n} הערות`],
  log_call: ["תיעדתי את השיחה", (n) => `תיעדתי ${n} שיחות`],
  create_reminder: ["קבעתי תזכורת", (n) => `קבעתי ${n} תזכורות`],
  create_task: ["פתחתי מטלה", (n) => `פתחתי ${n} מטלות`],
  complete_task: ["סימנתי את המטלה כבוצעה", (n) => `סימנתי ${n} מטלות כבוצעו`],
  delete_task: ["מחקתי את המטלה", (n) => `מחקתי ${n} מטלות`],
  update_task: ["עדכנתי את המטלה", (n) => `עדכנתי ${n} מטלות`],
  update_tour: ["עדכנתי את הסיור", (n) => `עדכנתי ${n} סיורים`],
  import_json: ["סיימתי את הייבוא", () => "סיימתי את הייבוא"],
};

/** A short human sentence of what actually happened in the database, e.g. "הוספתי את איש הקשר ופתחתי מטלה." Tours report through tourFollowUpPrompt. */
export function summarizeCrmResults(results: ExecResult[]): string {
  const counts = new Map<string, number>();
  for (const r of results) if (r.ok) counts.set(r.kind, (counts.get(r.kind) ?? 0) + 1);
  const parts: string[] = [];
  for (const [kind, n] of counts) {
    const phrase = KIND_PHRASES[kind];
    if (phrase) parts.push(n === 1 ? phrase[0] : phrase[1](n));
  }
  if (!parts.length) return "";
  const joined = parts.length === 1 ? parts[0] : `${parts.slice(0, -1).join(", ")} ו${parts[parts.length - 1]}`;
  return `${joined}.`;
}

export { HEB_FALLBACK as ACTIONS_DONE_FALLBACK_HE };

/**
 * Proactive next steps after Rita booked a tour: ask before sending anything
 * (nothing is sent automatically) and offer a pre-filled signature link.
 */
export function tourFollowUpPrompt(results: ExecResult[]): string {
  const tours = results.filter((r) => r.ok && r.kind === "schedule_tour" && r.report && typeof r.report === "object");
  if (!tours.length) return "";
  return tours.map((r) => {
    const t = r.report as { id: string; lead_id: string; client_name?: string; listing_id?: string | null; addresses?: string; when?: string };
    const name = t.client_name || "הלקוח";
    const qs = new URLSearchParams({ lead: t.lead_id, tour: t.id, template: "tour_agreement" });
    if (t.listing_id) qs.set("listing", t.listing_id);
    return [
      `הסיור עם ${name} נשמר: ${t.addresses ?? ""}, ${t.when ?? ""}. הוא מופיע במטלות תחת סיורים, ביומן ובציר הזמן של הלקוח.`,
      `לשלוח ל${name} הודעת אישור סיור עם הכתובות, התאריך והשעה?`,
      `להכין עבור ${name} הסכם סיור לחתימה? ההסכם נפתח לבדיקה ולא יישלח ללא אישורך.`,
      `[הכנת הסכם סיור לחתימה](/signatures?${qs.toString()})`,
    ].join("\n");
  }).join("\n\n");
}
