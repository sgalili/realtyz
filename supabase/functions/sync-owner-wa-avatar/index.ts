// Fetches the authenticated user's own WhatsApp profile photo (Green API)
// and stores it as their TORAFF profile avatar. Best-effort, never throws.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.57.4";
import { resolveGreenCreds, fetchGreenAvatar, toIntlDigits } from "../_shared/greenApiCreds.ts";
import { getLinkedPhone } from "../_shared/greenApi.ts";
import { safeFetch, readCapped } from "../_shared/safeFetch.ts";
import { reportDeployed } from "../_shared/deployMark.ts";

reportDeployed("sync-owner-wa-avatar", "2026-12-18b");

const EXT: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" };

/** Loads an image and, when it really is one, keeps a lasting copy (WhatsApp photo links expire). */
async function keepImage(admin: any, ownerId: string, url: string): Promise<string | null> {
  try {
    const res = await safeFetch(url, { httpsOnly: true, timeoutMs: 6000, signal: AbortSignal.timeout(6000) });
    const type = res.headers.get("content-type")?.split(";")[0]?.trim() ?? "";
    if (!res.ok || !EXT[type]) { await res.body?.cancel(); return null; }
    const bytes = await readCapped(res, 3_000_000);
    if (!bytes.length) return null;
    const path = `profile-avatars/${ownerId}-${Date.now()}.${EXT[type]}`;
    const { error } = await admin.storage.from("media-library").upload(path, bytes, { contentType: type, upsert: false });
    if (error) return null;
    return admin.storage.from("media-library").getPublicUrl(path).data.publicUrl as string;
  } catch { return null; }
}

/** True when the stored photo still loads. */
async function stillLoads(url: string): Promise<boolean> {
  try {
    const res = await safeFetch(url, { httpsOnly: true, timeoutMs: 5000, signal: AbortSignal.timeout(5000) });
    const ok = res.ok && (res.headers.get("content-type") ?? "").startsWith("image/");
    await res.body?.cancel();
    return ok;
  } catch { return false; }
}

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });

  try {
    const url = Deno.env.get("SUPABASE_URL")!;
    const anon = Deno.env.get("SUPABASE_ANON_KEY")!;
    const service = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const authHeader = req.headers.get("Authorization") ?? "";

    const userClient = createClient(url, anon, { global: { headers: { Authorization: authHeader } } });
    const { data: auth } = await userClient.auth.getUser();
    const user = auth?.user;
    if (!user) return json({ error: "unauthorized" }, 401);

    const admin = createClient(url, service);

    // Optional target: a Super Admin may resolve another workspace owner's photo.
    let body: Record<string, unknown> = {};
    try { body = await req.json(); } catch { /* empty body */ }
    const requested = typeof body.owner_id === "string" ? body.owner_id : null;
    let targetId = user.id;
    let targetMeta: Record<string, unknown> | null = (user.user_metadata as Record<string, unknown> | null) ?? null;
    let targetPhone: string | null | undefined = user.phone;
    if (requested && requested !== user.id) {
      const { data: role } = await admin.from("user_roles").select("role")
        .eq("user_id", user.id).eq("role", "super_admin").maybeSingle();
      if (!role) return json({ error: "forbidden" }, 403);
      targetId = requested;
      const { data: tu } = await admin.auth.admin.getUserById(requested);
      targetMeta = (tu?.user?.user_metadata as Record<string, unknown> | null) ?? null;
      targetPhone = tu?.user?.phone ?? null;
    }

    // Don't overwrite an avatar the user already has, unless asked to repair one that no longer loads.
    const refresh = body.refresh === true;
    const { data: profile } = await admin
      .from("profiles")
      .select("avatar_url, phone")
      .eq("id", targetId)
      .maybeSingle();
    const current = profile?.avatar_url ?? null;
    if (current && (!refresh || await stillLoads(current))) return json({ updated: false, reason: "avatar_exists", avatar_url: current });
    const save = async (url: string) => {
      await admin.from("profiles").update({ avatar_url: url }).eq("id", targetId);
      await admin.auth.admin.updateUserById(targetId, { user_metadata: { ...(targetMeta ?? {}), avatar_url: url } });
      return json({ updated: true, avatar_url: url });
    };
    // A broken photo is never left in place: with no other source the generic avatar shows.
    const giveUp = async (reason: string) => {
      if (current) await admin.from("profiles").update({ avatar_url: null }).eq("id", targetId);
      return json({ updated: !!current, reason, avatar_url: null });
    };
    // A photo from the sign in provider (Google, Facebook) comes before WhatsApp.
    for (const key of ["picture", "avatar_url"]) {
      const candidate = typeof targetMeta?.[key] === "string" ? String(targetMeta[key]) : "";
      if (candidate && candidate !== current) { const kept = await keepImage(admin, targetId, candidate); if (kept) return await save(kept); }
    }

    // Own Green API line first; otherwise the platform Green API instance is
    // used read-only to look up the new user's own WhatsApp profile photo.
    const ownCreds = await resolveGreenCreds(admin, targetId);
    // Fallback is restricted to the platform's own (Super Admin) line — never another customer's workspace.
    let creds = ownCreds;
    if (!creds) {
      const { data: admins } = await admin.from("user_roles").select("user_id").eq("role", "super_admin").limit(10);
      for (const a of admins ?? []) {
        creds = await resolveGreenCreds(admin, String((a as { user_id: string }).user_id));
        if (creds) break;
      }
    }
    if (!creds) return await giveUp("no_whatsapp_connection");

    const phone =
      toIntlDigits(profile?.phone) ??
      toIntlDigits(targetMeta?.phone) ??
      toIntlDigits(targetMeta?.phone_number) ??
      toIntlDigits(targetPhone) ??
      (ownCreds ? await getLinkedPhone(ownCreds).catch(() => null) : null);
    const digits = toIntlDigits(phone);
    if (!digits) return await giveUp("no_phone");

    const avatar = await fetchGreenAvatar(creds, `${digits}@c.us`);
    if (!avatar) return await giveUp("no_wa_avatar");
    const kept = await keepImage(admin, targetId, avatar);
    if (!kept) return await giveUp("no_wa_avatar");
    return await save(kept);
  } catch (e) {
    return json({ updated: false, error: e instanceof Error ? e.message : "unknown" }, 200);
  }
});
