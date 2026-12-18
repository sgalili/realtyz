// broker-gender-guess
// Super Admin only. A second, AI based pass over pending broker cards that the automatic sort left without a gender.
// Returns only confident answers; the client saves each through save_pending_broker_gender, which also learns the name.
import { corsHeaders } from "npm:@supabase/supabase-js@2/cors";
import { z } from "npm:zod@3";
import { adminClient, requireCaller, isSuperAdmin } from "../_shared/authz.ts";
import { reportDeployed } from "../_shared/deployMark.ts";
reportDeployed("broker-gender-guess", "2026-12-18a");

const schema = z.object({ people: z.array(z.object({ id: z.string().uuid(), name: z.string().trim().min(1).max(120) })).min(1).max(80) });
const json = (d: unknown, status = 200) => new Response(JSON.stringify(d), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  const caller = await requireCaller(req, ["user"]); if (caller instanceof Response) return caller;
  const admin = adminClient();
  if (caller.kind !== "user" || !await isSuperAdmin(caller.userId, admin)) return json({ error: "forbidden" }, 403);
  const parsed = schema.safeParse(await req.json().catch(() => null)); if (!parsed.success) return json({ error: "invalid_input" }, 400);
  const key = Deno.env.get("LOVABLE_API_KEY"); if (!key) return json({ error: "ai_unavailable" }, 503);
  const people = parsed.data.people;
  const system = [
    "את מקבלת רשימת שמות של מתווכי נדל״ן בישראל (עברית, ערבית, רוסית, אנגלית ועוד).",
    "לכל שם החזירי male או female רק כשהשם הפרטי מעיד על כך בבירור. שם יוניסקס, שם עסק או שם לא ברור: unknown.",
    'החזירי JSON בלבד: {"results":[{"i":0,"g":"male|female|unknown"}]} כאשר i הוא מספר השורה.',
  ].join("\n");
  try {
    const res = await fetch("https://ai.gateway.lovable.dev/v1/chat/completions", {
      method: "POST", headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({ model: "google/gemini-2.5-flash", response_format: { type: "json_object" }, messages: [{ role: "system", content: system }, { role: "user", content: people.map((p, i) => `${i}. ${p.name}`).join("\n") }] }),
    });
    if (!res.ok) return json({ error: `ai_${res.status}` }, 502);
    const raw = String((await res.json())?.choices?.[0]?.message?.content ?? "");
    const out = (JSON.parse(raw.slice(raw.indexOf("{"), raw.lastIndexOf("}") + 1))?.results ?? []) as { i?: number; g?: string }[];
    const results = out.flatMap((r) => {
      const p = typeof r.i === "number" ? people[r.i] : undefined;
      return p && (r.g === "male" || r.g === "female") ? [{ id: p.id, gender: r.g }] : [];
    });
    return json({ results });
  } catch (e) { return json({ error: String(e).slice(0, 120) }, 500); }
});
