// Mirrors an external image URL into the workspace's media-library bucket and
// creates a media_library row so downstream flows can rely on DB-hosted URLs.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.4";
import { safeFetch, readCapped } from "../_shared/safeFetch.ts";
import { corsHeaders } from 'npm:@supabase/supabase-js@2/cors';
import { isPublicYad2Cache, isTrustedYad2Image } from './imageSource.ts';
import { watermarkImageBytes } from '../_shared/imageWatermark.ts';
import { reportDeployed } from '../_shared/deployMark.ts';
reportDeployed('mirror-external-image', '2026-12-27a');

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const ANON_KEY = Deno.env.get("SUPABASE_ANON_KEY")!;
const SERVICE_ROLE = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

function extFromContentType(ct: string, fallback = "jpg") {
  const m = ct.toLowerCase();
  if (m.includes("png")) return "png";
  if (m.includes("webp")) return "webp";
  if (m.includes("gif")) return "gif";
  if (m.includes("bmp")) return "bmp";
  if (m.includes("svg")) return "svg";
  if (m.includes("jpeg") || m.includes("jpg")) return "jpg";
  return fallback;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  try {
    const auth = req.headers.get("Authorization") || "";
    if (!auth.startsWith("Bearer ")) return json({ ok: false, error: "unauthorized" }, 401);
    const userClient = createClient(SUPABASE_URL, ANON_KEY, {
      global: { headers: { Authorization: auth } },
    });
    const { data: { user } } = await userClient.auth.getUser();
    if (!user) return json({ ok: false, error: "unauthorized" }, 401);

    const body = await req.json().catch(() => ({}));
    const url = String((body as { url?: unknown }).url ?? "").trim();
    if (!/^https?:\/\//i.test(url)) return json({ ok: false, error: "bad_url" }, 400);
    const yad2Import = (body as { source?: string }).source === 'yad2';
    const parsed = new URL(url);
    const cachedYad2 = isPublicYad2Cache(parsed, SUPABASE_URL);
    if (yad2Import) {
      if (!cachedYad2 && !isTrustedYad2Image(parsed)) return json({ ok: false, error: 'untrusted_yad2_image' }, 400);
    }

    let origin = "";
    try { origin = new URL(url).origin; } catch { /* noop */ }
    const res = await safeFetch(url, {
      headers: {
        "User-Agent":
          "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
        Accept: "image/avif,image/webp,image/apng,image/*,*/*;q=0.8",
        ...(origin ? { Referer: origin + "/" } : {}),
      },
      maxRedirects: yad2Import || cachedYad2 ? 0 : 3,
      timeoutMs: 20_000,
    }).catch(() => null);
    if (!res) return json({ ok: false, error: "blocked_url" }, 400);
    if (!res.ok) return json({ ok: false, error: `fetch_failed_${res.status}` }, 502);
    let ct = (res.headers.get("content-type") || "").toLowerCase();
    let buf = await readCapped(res, 15 * 1024 * 1024).catch(() => null);
    if (!buf) return json({ ok: false, error: "image_too_large" }, 413);
    if (buf.byteLength < 200) return json({ ok: false, error: "image_too_small" }, 415);

    // Magic-byte sniffing — some CDNs (facebook, etc.) return octet-stream / text.
    const sniff = (() => {
      if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return "image/jpeg";
      if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) return "image/png";
      if (buf[0] === 0x47 && buf[1] === 0x49 && buf[2] === 0x46) return "image/gif";
      if (buf[0] === 0x42 && buf[1] === 0x4d) return "image/bmp";
      if (
        buf[0] === 0x52 && buf[1] === 0x49 && buf[2] === 0x46 && buf[3] === 0x46 &&
        buf[8] === 0x57 && buf[9] === 0x45 && buf[10] === 0x42 && buf[11] === 0x50
      ) return "image/webp";
      if (
        (buf[4] === 0x66 && buf[5] === 0x74 && buf[6] === 0x79 && buf[7] === 0x70) &&
        (buf[8] === 0x61 || buf[8] === 0x68) // avif / heic family
      ) return "image/avif";
      return "";
    })();
    if (sniff) ct = sniff;
    else if (!ct.startsWith("image/")) return json({ ok: false, error: "not_an_image" }, 415);

    // The cache already hosts this image. Validate it, then preserve its identity.
    if (cachedYad2) return json({ ok: true, public_url: url });

    // Imported images are stored with the TORAFF watermark (JPEG and PNG; other formats stay as they are).
    const marked = await watermarkImageBytes(buf).catch(() => null);
    if (marked) { buf = marked.bytes as typeof buf; ct = marked.mime; }
    const ext = extFromContentType(ct);
    const key = `${user.id}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
    const admin = createClient(SUPABASE_URL, SERVICE_ROLE);
    const { error: upErr } = await admin.storage.from("media-library").upload(key, buf, {
      contentType: ct,
      upsert: false,
    });
    if (upErr) return json({ ok: false, error: upErr.message }, 500);
    const { data: pub } = admin.storage.from("media-library").getPublicUrl(key);
    const publicUrl = pub.publicUrl;

    await admin.from("media_library").insert({
      user_id: user.id,
      file_name: url.split("/").pop()?.split("?")[0] || `image.${ext}`,
      storage_path: key,
      public_url: publicUrl,
      mime_type: ct,
      size_bytes: buf.byteLength,
      media_kind: "image",
      source: "external_mirror",
      source_metadata: { source_url: url },
    });

    return json({ ok: true, public_url: publicUrl });
  } catch (e) {
    return json({ ok: false, error: (e as Error).message ?? "unexpected" }, 500);
  }
});
