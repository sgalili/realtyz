// In-app action buttons appended to Rita replies. The chat renders each
// "[label](/path)" as a button (src/lib/ritaChatPresentation.ts), so every
// link points only at authorized screens of the signed-in broker.

const clean = (value: unknown, fallback: string) =>
  String(value ?? "").replace(/[\[\]()\n]/g, " ").replace(/\s+/g, " ").trim().slice(0, 40) || fallback;

const link = (label: string, href: string) => `[${label}](${href})`;

export const leadCardLink = (id: string, name?: unknown) => link(`כרטיס ${clean(name, "הלקוח")}`, `/lead-crm/${encodeURIComponent(id)}`);
export const leadMessageLink = (id: string, name?: unknown) => link(`הכנת הודעה ל${clean(name, "לקוח")}`, `/inbox?lead=${encodeURIComponent(id)}`);
export const taskLink = (id: string, title?: unknown) => link(`משימה: ${clean(title, "פתיחה")}`, `/command-center?tab=tasks&focus=${encodeURIComponent(id)}`);
export const tourLink = (id: string, name?: unknown) => link(`סיור: ${clean(name, "פתיחה")}`, `/command-center?tab=tours&focus=${encodeURIComponent(id)}`);
export const propertyLink = (id: string, title?: unknown) => link(`נכס: ${clean(title, "פתיחה")}`, `/properties/${encodeURIComponent(id)}`);

type Result = { kind: string; ok: boolean; id?: string; report?: unknown };

/** Buttons for records Rita just created or changed; deduplicated by target. */
export function crmResultLinks(results: Result[]): string {
  const out: string[] = [];
  const seen = new Set<string>();
  const add = (value: string) => { const href = value.slice(value.indexOf("](")); if (!seen.has(href)) { seen.add(href); out.push(value); } };
  for (const r of results) {
    if (!r.ok || !r.id) continue;
    switch (r.kind) {
      case "create_contact": case "update_contact": case "merge_contacts":
        add(leadCardLink(r.id)); break;
      case "create_property": case "update_property":
        add(propertyLink(r.id)); break;
      case "create_task": case "create_reminder": case "update_task":
        add(taskLink(r.id)); break;
      case "schedule_tour": case "update_tour": {
        const t = (r.report ?? {}) as { client_name?: string; lead_id?: string };
        add(tourLink(r.id, t.client_name));
        if (t.lead_id) add(leadCardLink(t.lead_id, t.client_name));
        break;
      }
    }
    if (out.length >= 4) break;
  }
  return out.join("\n");
}

export type ScheduleRow = { kind: "task" | "tour"; id: string; title: string; when: string | null; lead_id?: string | null };

/** Plain Hebrew list of upcoming tasks and tours with one button per row. */
export function renderScheduleAnswer(rows: ScheduleRow[]): string {
  if (!rows.length) return "אין משימות או סיורים פתוחים שמתאימים לבקשה.";
  const fmt = (iso: string | null) => iso
    ? new Date(iso).toLocaleString("he-IL", { timeZone: "Asia/Jerusalem", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })
    : "ללא מועד";
  const lines = rows.map((r, i) => `${i + 1}. ${r.kind === "tour" ? "סיור" : "משימה"}: ${clean(r.title, "ללא כותרת")}, ${fmt(r.when)}`);
  const buttons = rows.slice(0, 4).map((r) => r.kind === "tour" ? tourLink(r.id, r.title) : taskLink(r.id, r.title));
  return [lines.join("\n"), buttons.join("\n")].join("\n\n");
}
