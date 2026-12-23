import { requireCaller, canAccessWorkspace } from "../_shared/authz.ts";
// Streams the recording of one of Rita's phone calls (call_records) to someone allowed to see that call:
// the call's own workspace, a member of it, or a super admin. The audio is read from the call provider by conversation id.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.4";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};
const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { ...corsHeaders, "Content-Type": "application/json" } });

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  const caller = await requireCaller(req, ["user"]);
  if (caller instanceof Response) return caller;
  try {
    const { call_id } = await req.json().catch(() => ({}));
    if (!call_id || typeof call_id !== "string") return json({ error: "call_id required" }, 400);
    const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
    const { data: call } = await admin.from("call_records").select("user_id,recording_url,elevenlabs_conversation_id").eq("id", call_id).maybeSingle();
    if (!call) return json({ error: "not_found" }, 404);
    if (caller.kind === "user" && !(await canAccessWorkspace(caller.userId, call.user_id, admin))) return json({ error: "forbidden" }, 403);
    if (call.recording_url) return json({ url: call.recording_url });
    if (!call.elevenlabs_conversation_id) return json({ error: "no_recording" }, 404);
    const key = Deno.env.get("ELEVENLABS_API_KEY");
    if (!key) return json({ error: "no_recording" }, 404);
    const res = await fetch(`https://api.elevenlabs.io/v1/convai/conversations/${encodeURIComponent(call.elevenlabs_conversation_id)}/audio`, { headers: { "xi-api-key": key } });
    if (!res.ok) return json({ error: "no_recording", status: res.status }, 404);
    return new Response(res.body, { headers: { ...corsHeaders, "Content-Type": res.headers.get("content-type") ?? "audio/mpeg", "Cache-Control": "private, max-age=3600" } });
  } catch (error) {
    return json({ error: error instanceof Error ? error.message : "failed" }, 500);
  }
});
