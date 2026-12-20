// Super Admin only: permanently deletes accounts matched by Israeli phone numbers,
// purging their public data and then the login account itself.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { z } from "https://esm.sh/zod@3.25.76";
import { userDeletionProtection } from '../_shared/userDeletionPolicy.ts';
import { reportDeployed } from '../_shared/deployMark.ts';
reportDeployed('super-admin-delete-users', '2026-12-20a');

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });

// The name and every known number of an account, read before it is purged, for the blocked list in the archive.
async function blockedSnapshot(admin: any, id: string, extra = '') {
  const [{ data: p }, { data: c }] = await Promise.all([
    admin.from('profiles').select('full_name,phone').eq('id', id).maybeSingle(),
    admin.from('broker_whatsapp_contacts').select('whatsapp_phone').eq('broker_id', id),
  ]);
  const phones = [extra, p?.phone ?? '', ...((c ?? []) as { whatsapp_phone: string | null }[]).map(r => r.whatsapp_phone ?? '')].filter(Boolean);
  return { name: (p?.full_name as string | null) ?? null, phones };
}
async function recordBlocked(admin: any, id: string, snap: { name: string | null; phones: string[] }) {
  if (!snap.phones.length) return;
  await admin.rpc('record_deleted_contact', { _user: id, _phones: snap.phones, _name: snap.name }).then(() => {}, () => {});
}

const Body = z.object({ phones: z.array(z.string().min(9).max(20)).max(50).default([]), user_ids: z.array(z.string().uuid()).max(50).default([]), dry_run: z.boolean().default(false) }).refine(b => (b.phones.length > 0) !== (b.user_ids.length > 0));
const tail9 = (v: string) => { const d = v.replace(/\D/g, ""); return d.length >= 9 ? d.slice(-9) : ""; };

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  try {
    const url = Deno.env.get("SUPABASE_URL");
    const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    if (!url || !anonKey || !serviceKey) throw new Error("configuration_missing");
    const auth = req.headers.get("Authorization") ?? "";
    if (!auth.startsWith("Bearer ")) return json({ error: "unauthorized" }, 401);
    const userClient = createClient(url, anonKey, { global: { headers: { Authorization: auth } } });
    const { data: { user: caller } } = await userClient.auth.getUser();
    if (!caller) return json({ error: "unauthorized" }, 401);
    const admin = createClient(url, serviceKey);
    const { data: roles } = await admin.from("user_roles").select("role").eq("user_id", caller.id);
    if (!(roles ?? []).some((r) => r.role === "super_admin")) return json({ error: "forbidden" }, 403);

    const parsed = Body.safeParse(await req.json());
    if (!parsed.success) return json({ error: parsed.error.flatten().fieldErrors }, 400);
    const wanted = new Set(parsed.data.phones.map(tail9).filter(Boolean));

    const matches: { id: string; phone: string }[] = [];
    for (const id of new Set(parsed.data.user_ids)) {
      const { data, error } = await admin.auth.admin.getUserById(id);
      if (error || !data.user) continue;
      matches.push({ id, phone: tail9(data.user.phone ?? "") });
    }
    for (let page = 1; wanted.size > 0 && page < 100; page++) {
      const { data, error } = await admin.auth.admin.listUsers({ page, perPage: 1000 });
      if (error) throw error;
      for (const u of data.users) {
        const cands = [u.phone ?? "", u.email ?? "", String(u.user_metadata?.phone ?? ""), String(u.user_metadata?.phone_number ?? "")];
        const hit = cands.map(tail9).find((t) => t && wanted.has(t));
        if (hit) matches.push({ id: u.id, phone: hit });
      }
      if (data.users.length < 1000) break;
    }

    const results: { user_id?: string; phone: string; status: string; rows?: number; detail?: string }[] = [];
    for (const m of matches) {
      const { data: r, error: roleError } = await admin.from("user_roles").select("role").eq("user_id", m.id);
      if (roleError) throw roleError;
      const protection = userDeletionProtection(caller.id, m.id, (r ?? []).map(x => x.role));
      if (protection) { results.push({ user_id: m.id, phone: m.phone, status: protection }); continue; }
      if (parsed.data.dry_run) { results.push({ user_id: m.id, phone: m.phone, status: "found" }); continue; }
      // Remove owned files through Storage API before Auth deletion (never direct storage writes).
      let storageFailed = false;
      while (true) {
        const { data: files, error: filesError } = await admin.rpc("account_owned_files", { _uid: m.id });
        if (filesError) { storageFailed = true; break; }
        if (!files?.length) break;
        for (const bucket of new Set(files.map(f => f.bucket_id))) {
          const { error } = await admin.storage.from(bucket).remove(files.filter(f => f.bucket_id === bucket).map(f => f.name));
          if (error) { storageFailed = true; break; }
        }
        if (storageFailed) break;
      }
      if (storageFailed) { results.push({ user_id: m.id, phone: m.phone, status: "storage_failed" }); continue; }
      const snap = await blockedSnapshot(admin, m.id, m.phone);
      const { data: rows, error: pErr } = await admin.rpc("admin_purge_user_data", { _uid: m.id });
      if (pErr) { console.error('admin purge failed', pErr.message); results.push({ user_id: m.id, phone: m.phone, status: 'purge_failed', detail: pErr.message.slice(0, 200) }); continue; }
      const { error: dErr } = await admin.auth.admin.deleteUser(m.id);
      results.push({ user_id: m.id, phone: m.phone, status: dErr ? "delete_failed" : "deleted", rows: rows as number, detail: dErr?.message?.slice(0, 200) });
      if (!dErr) await recordBlocked(admin, m.id, snap);
    }
    // A profile left without a sign in account (an old import or an earlier partial delete) is purged directly.
    for (const id of new Set(parsed.data.user_ids)) {
      if (matches.some(m => m.id === id)) continue;
      const { data: prof } = await admin.from("profiles").select("id").eq("id", id).maybeSingle();
      if (!prof) { results.push({ user_id: id, phone: "", status: "not_found" }); continue; }
      const { data: r } = await admin.from("user_roles").select("role").eq("user_id", id);
      const protection = userDeletionProtection(caller.id, id, (r ?? []).map(x => x.role));
      if (protection) { results.push({ user_id: id, phone: "", status: protection }); continue; }
      if (parsed.data.dry_run) { results.push({ user_id: id, phone: "", status: "found" }); continue; }
      const snap = await blockedSnapshot(admin, id);
      const { data: rows, error: pErr } = await admin.rpc("admin_purge_user_data", { _uid: id });
      if (pErr) { results.push({ user_id: id, phone: "", status: "purge_failed", detail: pErr.message.slice(0, 200) }); continue; }
      await admin.from("profiles").delete().eq("id", id);
      results.push({ user_id: id, phone: "", status: "deleted", rows: rows as number });
      await recordBlocked(admin, id, snap);
    }
    for (const p of wanted) if (!matches.some((m) => m.phone === p)) results.push({ phone: p, status: "not_found" });

    await admin.from("audit_logs").insert({ user_id: caller.id, action: "super_admin_delete_users", details: { results } } as never).then(() => {}, () => {});
    return json({ ok: true, results });
  } catch (e) {
    return json({ error: e instanceof Error ? e.message : "server_error" }, 500);
  }
});
