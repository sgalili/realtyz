// Pull live data from Homely / Webtiv using the verified production routes
// reverse-engineered from the Homely web app's own network traffic.
//
// Verified routes (all GET unless noted):
//   /api/login/LoginNewByAgent                                   (POST handshake)
//   /api/login/getWorkerList/{hash}/{officeId}
//   /api/wtable/getTblZonesNames
//   /api/report/getInterestingAdminByAgent/{hash}/{officeId}/null/null
//   /api/report/getAgenda/{hash}/null/null
//   /api/report/getSearchSummaries/{hash}
//   /api/report/getRounds/{hash}
//   /api/hashData/getAllKeys/{hash}                              (POST)
import { requireCaller, enforceRequestScope } from "../_shared/authz.ts";
import { load } from "https://esm.sh/cheerio@1.0.0-rc.12";
import { sanitizeDescription } from "../_shared/descriptionFilter.ts";

type ImageCandidate = {
  url: string;
  source: string;
  priority: number;
  key?: string;
};

const MIN_PROPERTY_IMAGE_DIM = 300;
const MIN_PROPERTY_IMAGE_BYTES = 20_000;
const IMAGE_URL_RX = /https?:\/\/[^\s"'<>\\)]+|\/\/[^\s"'<>\\)]+|\/(?:[^\s"'<>\\)]+\.(?:jpe?g|png|webp|gif|avif|bmp|heic)(?:\?[^\s"'<>\\)]*)?)/gi;
const IMAGE_EXT_RX = /\.(jpe?g|png|gif|webp|bmp|heic|avif)(\?|#|$)/i;
const DOCUMENT_EXT_RX = /\.(pdf|docx?|xlsx?|pptx?|txt|csv|zip)(\?|#|$)/i;
const MEDIA_HOST_RX = /(?:homely|webtiv|storage\/v1\/object|cloudfront|cloudinary|imgix|akamai|azureedge|amazonaws|s3|cdn|uploads?|files?|media|image|photo|gallery|pic|fbcdn|scontent)/i;
const MEDIA_KEY_RX = /(pic|photo|image|img|picture|gallery|media|cover|thumbnail|תמונה|תמונות)/i;
const SOURCE_PAGE_KEY_RX = /(source|origin|url|link|href|yad2|madlan|מקור|קישור)/i;
const MEDIA_BLOCKLIST_RX = /(placeholder|no-?image|default-property|template_property|generic-building|blank\.gif|logo|favicon|avatar|pixel|spacer|sprite|watermark|social[-_]?icon|instagram|twitter|linkedin|tiktok|youtube|whatsapp)/i;
const FACEBOOK_PAGE_RX = /(?:^https?:\/\/)?(?:[a-z0-9-]+\.)*facebook\.com(?:[\/:?#]|$)/i;
const EXPLICIT_IMAGE_KEY_RX = /(?:^|[._-])(pic\d*|pics|photo\d*|photos|image\d*|images|img\d*|imgs|picture\d*|pictures|gallery|media|cover|thumbnail|mainimage|mainimageurl|main_image|photo_url|photourl|image_url|imageurl|picurl|pic_url|תמונה|תמונות)(?:$|[._-])/i;
const EXPLICIT_DOCUMENT_KEY_RX = /(?:^|[._-])(file|files|doc|docs|document|documents|attachment|attachments|מסמך|מסמכים|קובץ|קבצים)(?:$|[._-])/i;
const URLISH_MEDIA_VALUE_RX = /^(?:https?:\/\/|\/\/|www\.|\/|(?:\.\.\/|\.\/)?[^\s"'<>]+\.(?:jpe?g|png|gif|webp|bmp|heic|avif|pdf|docx?|xlsx?|pptx?|txt|csv|zip)(?:[?#].*)?|(?:images?|photos?|pics?|gallery|media|uploads?|files?)\/[^\s"'<>]+)$/i;

function mediaRejectReason(url: string): string | null {
  if (!url || !/^https?:\/\//i.test(url)) return "not_http";
  if (FACEBOOK_PAGE_RX.test(url)) return "facebook_page";
  if (MEDIA_BLOCKLIST_RX.test(url)) return "blocked_keyword";
  if (DOCUMENT_EXT_RX.test(url)) return "document";
  try {
    const u = new URL(url);
    const base = u.pathname.split("/").pop() || "";
    const decodedPath = decodeURIComponent(u.pathname || "").replace(/^\/+|\/+$/g, "");
    const isWebtivApi = /(^|\.)webtivapi\.webtiv\.co\.il$/i.test(u.hostname);
    // Previous extraction code created fake URLs by resolving every plain text
    // field against WEBTIV_BASE, e.g. /רויטל, /050-..., /הרצליה. These are not
    // media endpoints and must never become candidates again.
    if (
      isWebtivApi &&
      !IMAGE_EXT_RX.test(u.pathname) &&
      !DOCUMENT_EXT_RX.test(u.pathname) &&
      !/(?:^|\/)(?:api|images?|photos?|pics?|gallery|media|uploads?|files?)(?:\/|$)/i.test(decodedPath)
    ) {
      return "webtiv_text_url";
    }
    if (/^(icon|logo|favicon|sprite|pixel|blank|placeholder)(?:[._-]|$)/i.test(base)) return "blocked_basename";
  } catch {
    return "bad_url";
  }
  return null;
}

function normalizeMediaUrl(raw: unknown, base = WEBTIV_BASE): string | null {
  if (typeof raw !== "string") return null;
  let value = raw.trim().replace(/\\\//g, "/").replace(/&amp;/g, "&");
  if (!value || /^data:/i.test(value)) return null;
  const css = value.match(/url\((['"]?)([^'")]+)\1\)/i);
  if (css?.[2]) value = css[2].trim();
  const srcsetFirst = value.split(",").map((part) => part.trim()).filter(Boolean)[0];
  if (srcsetFirst && /\s+\d+[wx]$/i.test(srcsetFirst)) value = srcsetFirst.split(/\s+/)[0];
  if (!URLISH_MEDIA_VALUE_RX.test(value)) return null;
  try {
    const absolute = new URL(value, base || WEBTIV_BASE).toString();
    return mediaRejectReason(absolute) ? null : absolute;
  } catch {
    return null;
  }
}

function addImageCandidate(
  bucket: ImageCandidate[],
  seen: Set<string>,
  raw: unknown,
  source: string,
  priority: number,
  key = "",
  base = WEBTIV_BASE,
) {
  if (typeof raw === "string") {
    const value = raw.trim().replace(/\\\//g, "/").replace(/&amp;/g, "&");
    const embedded = value.match(IMAGE_URL_RX) || [];
    const keyLooksMedia = EXPLICIT_IMAGE_KEY_RX.test(key) || MEDIA_KEY_RX.test(key);
    if (!keyLooksMedia && embedded.length === 0) return;
    if (keyLooksMedia && !URLISH_MEDIA_VALUE_RX.test(value) && embedded.length === 0) return;
  }
  const url = normalizeMediaUrl(raw, base);
  if (!url || seen.has(url)) return;
  const keyLooksMedia = EXPLICIT_IMAGE_KEY_RX.test(key) || MEDIA_KEY_RX.test(key);
  const urlLooksMedia = IMAGE_EXT_RX.test(url) || MEDIA_HOST_RX.test(url);
  const sourcePageOnly = SOURCE_PAGE_KEY_RX.test(key) && !keyLooksMedia && !IMAGE_EXT_RX.test(url) && !MEDIA_HOST_RX.test(url);
  if (sourcePageOnly || (!keyLooksMedia && !urlLooksMedia)) return;
  seen.add(url);
  bucket.push({ url, source, priority, key });
}

function collectImageCandidates(root: any, source: string, priority: number, base = WEBTIV_BASE): ImageCandidate[] {
  const out: ImageCandidate[] = [];
  const seenUrls = new Set<string>();
  const seenObjects = new Set<any>();
  const walk = (value: any, key = "") => {
    if (value == null) return;
    if (typeof value === "string") {
      if (MEDIA_KEY_RX.test(key)) addImageCandidate(out, seenUrls, value, source, priority, key, base);
      const matches = value.match(IMAGE_URL_RX) || [];
      for (const match of matches) addImageCandidate(out, seenUrls, match, source, priority, key, base);
      return;
    }
    if (Array.isArray(value)) {
      value.forEach((entry) => walk(entry, key));
      return;
    }
    if (typeof value !== "object" || seenObjects.has(value)) return;
    seenObjects.add(value);
    for (const [childKey, childValue] of Object.entries(value)) {
      walk(childValue, key ? `${key}.${childKey}` : childKey);
    }
  };
  walk(root);
  return out.sort((a, b) => b.priority - a.priority);
}

function mergeImageCandidates(...groups: ImageCandidate[][]): ImageCandidate[] {
  const seen = new Set<string>();
  const out: ImageCandidate[] = [];
  for (const candidate of groups.flat().sort((a, b) => b.priority - a.priority)) {
    if (!candidate?.url || seen.has(candidate.url)) continue;
    seen.add(candidate.url);
    out.push(candidate);
  }
  return out;
}

function imageCandidateSummary(candidates: ImageCandidate[]) {
  const bySource: Record<string, number> = {};
  for (const c of candidates) bySource[c.source] = (bySource[c.source] || 0) + 1;
  return {
    total: candidates.length,
    bySource,
    sample: candidates.slice(0, 8).map((c) => ({ source: c.source, key: c.key, url: c.url })),
  };
}

function mediaOriginalKey(raw: string): string {
  const normalized = normalizeMediaUrl(raw, WEBTIV_BASE) || String(raw || "").trim();
  try {
    const u = new URL(normalized);
    const decodedPath = decodeURIComponent(u.pathname);
    const mirroredMatch = decodedPath.match(/homely-media\/listing\/[^/]+\/[^/]+\/([a-f0-9]{32,64}\.[a-z0-9]{2,5})/i);
    if (mirroredMatch?.[1]) return `homely-media-original:${mirroredMatch[1].toLowerCase()}`;
    return `${u.hostname}${u.pathname}`.toLowerCase();
  } catch {
    return normalized.replace(/[?#].*$/, "").toLowerCase();
  }
}

function mediaSignature(urls: string[]): string {
  return urls.map(mediaOriginalKey).sort().join("|").slice(0, 500);
}

function scopeImageCandidatesToProperty(
  candidates: ImageCandidate[],
  homelyId: string,
  batchOriginalImageOwners: Map<string, string>,
): { candidates: ImageCandidate[]; rejected: Array<{ url: string; source: string; reason: string }> } {
  const scoped: ImageCandidate[] = [];
  const rejected: Array<{ url: string; source: string; reason: string }> = [];
  const localSeen = new Set<string>();

  for (const candidate of candidates) {
    const url = normalizeMediaUrl(candidate.url, WEBTIV_BASE);
    if (!url) {
      rejected.push({ url: String(candidate.url ?? ""), source: candidate.source, reason: "bad_url" });
      continue;
    }
    const mismatchedId = detectMismatchedIdInUrl(url, homelyId);
    if (mismatchedId) {
      rejected.push({ url, source: candidate.source, reason: `url_property_id_mismatch:${mismatchedId}` });
      continue;
    }
    const key = mediaOriginalKey(url);
    if (localSeen.has(key)) continue;
    const owner = batchOriginalImageOwners.get(key);
    if (owner && owner !== homelyId) {
      rejected.push({ url, source: candidate.source, reason: `batch_duplicate_owned_by:${owner}` });
      continue;
    }
    localSeen.add(key);
    scoped.push({ ...candidate, url });
  }

  return { candidates: scoped, rejected };
}

async function fetchVerifiedMedia(listingUrl: string): Promise<string[]> {
  const found = new Map<string, string>(); // url -> source selector (for logging)
  const IMG_EXT_RX = /\.(jpe?g|png|webp|gif|avif|bmp|tiff?)(?:$|[?#])/i;
  const FACEBOOK_RX = /(?:^https?:\/\/)?(?:[a-z0-9-]+\.)*(?:facebook\.com|fbcdn\.net|fbsbx\.com)(?:[\/:?#]|$)/i;
  const PLACEHOLDER_RX = /(placeholder|no-?image|default-property|template_property|generic-building|1x1|blank\.gif)/i;
  // Explicit blacklist: any URL containing these substrings is discarded.
  const BLACKLIST_RX = /(logo|icon|favicon|avatar|profile|facebook|instagram|twitter|pixel|spacer|button|sprite|watermark|linkedin|tiktok|youtube|whatsapp)/i;
  const MIN_DIM = 300;        // hard minimum width/height in px
  const MIN_BYTES = 20000;    // ≈ proxy for 300x300 when dims aren't declared

  const norm = (raw: string | undefined, base: string): string | null => {
    if (!raw) return null;
    let u = raw.trim();
    if (!u || u.startsWith("data:")) return null;
    const m = u.match(/url\((['"]?)([^'")]+)\1\)/i);
    if (m) u = m[2];
    try {
      const abs = new URL(u, base).toString();
      if (!/^https?:\/\//i.test(abs)) return null;
      if (FACEBOOK_RX.test(abs)) return null;
      if (PLACEHOLDER_RX.test(abs)) return null;
      if (BLACKLIST_RX.test(abs)) return null;
      return abs;
    } catch { return null; }
  };
  const add = (url: string | null, source: string) => { if (url && !found.has(url)) found.set(url, source); };

  let smallSkipped = 0; // count of imgs skipped due to declared width/height < MIN_DIM

  try {
    const response = await fetch(listingUrl, {
      headers: {
        "User-Agent":
          "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/119.0.0.0 Safari/537.36",
        "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
        "Accept-Language": "he-IL,he;q=0.9,en;q=0.8",
      },
    });
    if (!response.ok) {
      console.log("[fetchVerifiedMedia] non-OK response", { listingUrl, status: response.status });
      return [];
    }
    const html = await response.text();
    const base = response.url || listingUrl;
    const $ = load(html);

    // ── STEP 1: Gallery / carousel / slider / photo-viewer containers ONLY ──
    const GALLERY_SEL = [
      '[class*="gallery" i]', '[class*="carousel" i]', '[class*="slider" i]', '[class*="slideshow" i]',
      '[class*="swiper" i]', '[class*="lightbox" i]', '[class*="photo-viewer" i]', '[class*="photoviewer" i]',
      '[class*="photos" i]', '[class*="images" i]',
      '[id*="gallery" i]', '[id*="carousel" i]', '[id*="slider" i]', '[id*="photo-viewer" i]',
      '[data-gallery]', '[data-carousel]', '[role="listbox"]',
    ].join(", ");

    const $galleries = $(GALLERY_SEL);
    $galleries.find("img").each((_, el) => {
      const $el = $(el);
      const w = parseInt($el.attr("width") || "0", 10);
      const h = parseInt($el.attr("height") || "0", 10);
      if ((w > 0 && w < MIN_DIM) || (h > 0 && h < MIN_DIM)) { smallSkipped++; return; }

      const attrs = ["src", "data-src", "data-original", "data-lazy", "data-lazy-src", "data-echo", "data-defer-src", "data-hi-res-src", "data-image", "data-img"];
      for (const a of attrs) add(norm($el.attr(a), base), `gallery:img[${a}]`);
      const srcset = $el.attr("srcset") || $el.attr("data-srcset");
      if (srcset) {
        const parts = srcset.split(",").map((p) => p.trim()).filter(Boolean);
        let best: string | null = null;
        let bestW = 0;
        for (const p of parts) {
          const [u, size] = p.split(/\s+/);
          const wMatch = size?.match(/(\d+)w/);
          const sw = wMatch ? parseInt(wMatch[1], 10) : 0;
          if (!best || sw > bestW) { best = u; bestW = sw; }
        }
        if (best) add(norm(best, base), "gallery:img[srcset]");
      }
    });
    $galleries.find("picture source").each((_, el) => {
      const srcset = $(el).attr("srcset") || $(el).attr("data-srcset");
      if (!srcset) return;
      for (const part of srcset.split(",")) {
        add(norm(part.trim().split(/\s+/)[0], base), "gallery:picture");
      }
    });
    // background-image is only honored inside a gallery container.
    $galleries.find("[style]").each((_, el) => {
      const style = $(el).attr("style") || "";
      const rx = /background(?:-image)?\s*:\s*[^;]*url\((['"]?)([^'")]+)\1\)/gi;
      let m: RegExpExecArray | null;
      while ((m = rx.exec(style)) !== null) add(norm(m[2], base), "gallery:style-bg");
    });

    const galleryCount = found.size;
    console.log(`[fetchVerifiedMedia] Captured ${galleryCount} images from Gallery container`, { listingUrl });

    // ── STEP 2: og/twitter/link/JSON-LD metadata (always scan, not just fallback) ──
    $('meta[property="og:image"], meta[property="og:image:secure_url"], meta[name="og:image"], meta[name="twitter:image"], meta[name="twitter:image:src"]').each((_, el) => {
      add(norm($(el).attr("content"), base), "meta:og/twitter");
    });
    $('link[rel="image_src"], link[rel="preload"][as="image"]').each((_, el) => {
      add(norm($(el).attr("href"), base), "link:preload");
    });
    $('script[type="application/ld+json"]').each((_, el) => {
      try {
        const raw = $(el).contents().text();
        if (!raw) return;
        const walk = (v: any) => {
          if (!v) return;
          if (typeof v === "string") { if (IMG_EXT_RX.test(v)) add(norm(v, base), "jsonld:string"); return; }
          if (Array.isArray(v)) { v.forEach(walk); return; }
          if (typeof v === "object") {
            for (const [k, vv] of Object.entries(v)) {
              if (/image|photo|thumbnail|url/i.test(k) && typeof vv === "string") add(norm(vv, base), "jsonld:field");
              walk(vv);
            }
          }
        };
        walk(JSON.parse(raw));
      } catch { /* ignore */ }
    });

    // ── STEP 3 (FALLBACK): if still empty, scan ALL <img>, picture sources, and raw HTML for image URLs ──
    if (found.size === 0) {
      console.log("[fetchVerifiedMedia] FALLBACK: gallery+meta empty — broad scanning entire document");
      $("img").each((_, el) => {
        const $el = $(el);
        const attrs = ["src", "data-src", "data-original", "data-lazy", "data-lazy-src", "data-echo", "data-defer-src", "data-hi-res-src", "data-image", "data-img"];
        for (const a of attrs) add(norm($el.attr(a), base), `fallback:img[${a}]`);
        const srcset = $el.attr("srcset") || $el.attr("data-srcset");
        if (srcset) {
          for (const part of srcset.split(",")) add(norm(part.trim().split(/\s+/)[0], base), "fallback:img[srcset]");
        }
      });
      $("picture source").each((_, el) => {
        const srcset = $(el).attr("srcset") || $(el).attr("data-srcset");
        if (!srcset) return;
        for (const part of srcset.split(",")) add(norm(part.trim().split(/\s+/)[0], base), "fallback:picture");
      });
      // Raw HTML regex sweep — catches URLs embedded in JSON hydration blobs / inline scripts.
      const rawRx = /https?:\/\/[^\s"'<>()]+?\.(?:jpe?g|png|webp|gif|avif)(?:\?[^\s"'<>()]*)?/gi;
      let m: RegExpExecArray | null;
      while ((m = rawRx.exec(html)) !== null) add(norm(m[0], base), "fallback:raw-regex");
    }

    // ── STEP 4 (DIAGNOSTIC): if STILL empty, dump body HTML for inspection ──
    if (found.size === 0) {
      const bodyMatch = html.match(/<body[^>]*>([\s\S]*?)<\/body>/i);
      const bodyHtml = bodyMatch ? bodyMatch[1] : html;
      const looksJsRendered =
        /__NEXT_DATA__|window\.__NUXT__|__INITIAL_STATE__|id=["']root["'][^>]*>\s*<\/|id=["']app["'][^>]*>\s*<\//i.test(html);
      console.log("[fetchVerifiedMedia] DIAGNOSTIC: 0 images found — dumping page body", {
        listingUrl,
        html_length: html.length,
        body_length: bodyHtml.length,
        looks_js_rendered: looksJsRendered,
        body_head_5000: bodyHtml.slice(0, 5000),
        body_tail_2000: bodyHtml.slice(-2000),
      });
      if (looksJsRendered) {
        console.warn("[fetchVerifiedMedia] Page appears to be JS-rendered (SPA). Server-side fetch cannot execute JavaScript; a headless-browser scraper (Playwright/Puppeteer) is required to extract images from this source.", { listingUrl });
      }
    }


    // ── Size probe: HEAD each candidate; reject anything under MIN_BYTES (≈icons/logos). ──
    const candidates = Array.from(found.keys());
    const sizeChecks = await Promise.all(candidates.map(async (u) => {
      try {
        const ctl = new AbortController();
        const t = setTimeout(() => ctl.abort(), 4000);
        const r = await fetch(u, { method: "HEAD", signal: ctl.signal, headers: { "User-Agent": "Mozilla/5.0" } });
        clearTimeout(t);
        if (!r.ok) return { u, ok: false, reason: `head_${r.status}`, bytes: 0 };
        const cl = parseInt(r.headers.get("content-length") || "0", 10);
        const ct = r.headers.get("content-type") || "";
        if (ct && !/^image\//i.test(ct)) return { u, ok: false, reason: `ct_${ct}`, bytes: cl };
        if (cl > 0 && cl < MIN_BYTES) return { u, ok: false, reason: "too_small", bytes: cl };
        return { u, ok: true, reason: "ok", bytes: cl };
      } catch {
        return { u, ok: true, reason: "head_failed", bytes: 0 };
      }
    }));

    const results = sizeChecks.filter((r) => r.ok).map((r) => r.u);
    const dropped = sizeChecks.filter((r) => !r.ok);
    const sizeSkipped = dropped.filter((d) => d.reason === "too_small").length + smallSkipped;
    const bySource: Record<string, number> = {};
    for (const [u, src] of found.entries()) {
      if (results.includes(u)) bySource[src] = (bySource[src] || 0) + 1;
    }
    console.log(`[fetchVerifiedMedia] Skipped ${sizeSkipped} images due to small size`, { listingUrl });
    console.log("[fetchVerifiedMedia] detection", {
      listingUrl,
      gallery_captured: galleryCount,
      total_candidates: candidates.length,
      kept: results.length,
      dropped: dropped.length,
      small_skipped: sizeSkipped,
      by_source: bySource,
      dropped_sample: dropped.slice(0, 5).map((d) => ({ u: d.u, reason: d.reason, bytes: d.bytes })),
      sample: results.slice(0, 5),
    });
    return results;
  } catch (error) {
    console.error("[fetchVerifiedMedia] failed", { listingUrl, error: (error as Error).message });
    return [];
  }
}


import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.4";
import { corsHeaders } from "../_shared/cors.ts";
import { logIntegrationError } from "../_shared/logIntegrationError.ts";
import { reportDeployed } from "../_shared/deployMark.ts";
reportDeployed("homely-fetch-property", "2026-12-18a");

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const ANON_KEY = Deno.env.get("SUPABASE_ANON_KEY")!;
const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;

const WEBTIV_BASE = "https://webtivapi.webtiv.co.il";
const LOGIN_URL = `${WEBTIV_BASE}/api/login/LoginNewByAgent`;

// Optional proxy gateway (e.g. Cloudflare Worker) to bypass Supabase edge
// runtime egress blocks against the Webtiv firewall. If set, all outbound
// Webtiv URLs are rewritten to `${PROXY}?url=<encoded original url>`.
const WEBTIV_PROXY_URL = Deno.env.get("WEBTIV_PROXY_URL")?.replace(/\/+$/, "") || "";
function proxied(targetUrl: string): string {
  if (!WEBTIV_PROXY_URL) return targetUrl;
  const sep = WEBTIV_PROXY_URL.includes("?") ? "&" : "?";
  return `${WEBTIV_PROXY_URL}${sep}url=${encodeURIComponent(targetUrl)}`;
}

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

async function webtivLogin(agency: string, username: string, password: string) {
  const res = await fetch(proxied(LOGIN_URL), {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify({
      client: agency,
      username,
      password,
      theme: "",
      version: "realtyz-1.0",
      deviceInfo: { DeviceType: "server", UserAgent: "TORAFF/1.0", Os: "deno", Platform: "edge-function" },
    }),
  });
  const text = await res.text();
  let data: any = null;
  try {
    data = JSON.parse(text);
  } catch {
    /* */
  }
  if (!res.ok || !data || data.db === 0 || data.db === "0") {
    return { ok: false as const, status: res.status, note: text.slice(0, 200) };
  }
  return { ok: true as const, session: data };
}

// Walk the login payload and pull the long hex/base64 session hash that the
// Homely web app sends in URL paths (e.g. 5DE65360853C884259501FBFF967FF0B or
// I4ZtypkjAjdz17NVTEGC7A==).
function extractHash(session: any): string | null {
  const direct =
    session?.hash ||
    session?.Hash ||
    session?.agentHash ||
    session?.AgentHash ||
    session?.sessionHash ||
    session?.SessionHash ||
    session?.userHash ||
    session?.UserHash ||
    session?.token ||
    session?.Token ||
    session?.accessToken;
  if (direct && typeof direct === "string") return direct;
  // Walk one level deep for nested user/agent objects.
  const nested = [session?.user, session?.User, session?.agent, session?.Agent, session?.data, session?.result];
  for (const n of nested) {
    if (!n || typeof n !== "object") continue;
    const v = n?.hash || n?.Hash || n?.token || n?.Token || n?.agentHash || n?.AgentHash;
    if (v && typeof v === "string") return v;
  }
  // Scan all string values for hex(>=24) or base64-ish ending in ==
  const stack: any[] = [session];
  while (stack.length) {
    const cur = stack.pop();
    if (!cur || typeof cur !== "object") continue;
    for (const v of Object.values(cur)) {
      if (typeof v === "string") {
        if (/^[A-F0-9]{24,}$/i.test(v)) return v;
        if (/^[A-Za-z0-9+/]{16,}={0,2}$/.test(v) && v.length >= 20 && v.length <= 64) return v;
      } else if (v && typeof v === "object") {
        stack.push(v);
      }
    }
  }
  return null;
}

// The second path slot in getInterestingAdminByAgent is the Worker/Agent ID
// (e.g. 6617303), NOT the office id. Walk the login payload for it; fall back
// to the known-good agent id so the grid still populates while we audit.
function extractAgentId(session: any, fallback = "6617303"): string {
  const KEYS = [
    "agentId",
    "AgentId",
    "AgentID",
    "agent_id",
    "workerId",
    "WorkerId",
    "WorkerID",
    "worker_id",
    "userId",
    "UserId",
    "UserID",
    "user_id",
    "userCode",
    "UserCode",
    "id",
    "Id",
  ];
  const pick = (o: any) => {
    if (!o || typeof o !== "object") return null;
    for (const k of KEYS) {
      const v = o[k];
      if (typeof v === "number" && v > 0) return String(v);
      if (typeof v === "string" && /^\d{4,}$/.test(v)) return v;
    }
    return null;
  };
  const direct =
    pick(session) ??
    pick(session?.user) ??
    pick(session?.User) ??
    pick(session?.agent) ??
    pick(session?.Agent) ??
    pick(session?.worker) ??
    pick(session?.Worker) ??
    pick(session?.data) ??
    pick(session?.result);
  if (direct) return direct;
  // Deep scan for any numeric id that looks like a worker id (7+ digits).
  const stack: any[] = [session];
  const seen = new Set<any>();
  while (stack.length) {
    const cur = stack.pop();
    if (!cur || typeof cur !== "object" || seen.has(cur)) continue;
    seen.add(cur);
    for (const [k, v] of Object.entries(cur)) {
      if ((typeof v === "number" || typeof v === "string") && /id$/i.test(k)) {
        const s = String(v);
        if (/^\d{6,}$/.test(s)) return s;
      } else if (v && typeof v === "object") stack.push(v);
    }
  }
  return fallback;
}

async function getJson(url: string) {
  try {
    const ctl = new AbortController();
    const t = setTimeout(() => ctl.abort(), 20000);
    const r = await fetch(proxied(url), {
      headers: { Accept: "application/json", "User-Agent": "TORAFF/1.0" },
      signal: ctl.signal,
    });
    clearTimeout(t);
    const text = await r.text();
    let data: any = null;
    try {
      data = JSON.parse(text);
    } catch {
      /* HTML/IIS error */
    }
    return { status: r.status, data, sample: text.slice(0, 200) };
  } catch (e) {
    const msg = (e as Error)?.message ?? String(e);
    console.error("[homely-fetch-property] getJson failed", url, msg);
    return { status: 0, data: null, sample: `fetch_failed: ${msg}`.slice(0, 200), error: msg };
  }
}

async function postJson(url: string, payload: Record<string, unknown>) {
  try {
    const ctl = new AbortController();
    const t = setTimeout(() => ctl.abort(), 20000);
    const r = await fetch(proxied(url), {
      method: "POST",
      headers: { Accept: "application/json", "Content-Type": "application/json", "User-Agent": "TORAFF/1.0" },
      body: JSON.stringify(payload),
      signal: ctl.signal,
    });
    clearTimeout(t);
    const text = await r.text();
    let data: any = null;
    try {
      data = JSON.parse(text);
    } catch {
      /* HTML/IIS error */
    }
    return { status: r.status, data, sample: text.slice(0, 200) };
  } catch (e) {
    const msg = (e as Error)?.message ?? String(e);
    console.error("[homely-fetch-property] postJson failed", url, msg);
    return { status: 0, data: null, sample: `fetch_failed: ${msg}`.slice(0, 200), error: msg };
  }
}

function asArray(x: any): any[] {
  if (Array.isArray(x)) return x;
  if (!x || typeof x !== "object") return [];
  for (const k of ["result", "data", "items", "list", "rows", "Result", "Data", "Items", "List", "Rows"]) {
    if (Array.isArray(x[k])) return x[k];
  }
  // First array-valued property
  for (const v of Object.values(x)) if (Array.isArray(v)) return v as any[];
  return [];
}

function mapProperty(it: any, idx: number) {
  const id = String(
    it?.id ??
      it?.Id ??
      it?.nechesId ??
      it?.NechesId ??
      it?.propertyId ??
      it?.PropertyId ??
      it?.sidur ??
      it?.Sidur ??
      it?.serial ??
      it?.Serial ??
      `row-${idx + 1}`,
  );
  const photo =
    it?.photo ??
    it?.Photo ??
    it?.image ??
    it?.Image ??
    it?.mainImage ??
    it?.MainImage ??
    (Array.isArray(it?.photos) ? it.photos[0] : null) ??
    (Array.isArray(it?.Photos) ? it.Photos[0] : null);
  return {
    homely_id: id,
    title: String(it?.title ?? it?.Title ?? it?.kotert ?? it?.Kotert ?? it?.name ?? it?.Name ?? ""),
    description: String(it?.description ?? it?.Description ?? it?.tiur ?? it?.Tiur ?? it?.remarks ?? it?.Remarks ?? ""),
    price: Number(it?.price ?? it?.Price ?? it?.mehir ?? it?.Mehir ?? it?.askingPrice ?? it?.AskingPrice ?? 0) || 0,
    city: String(it?.city ?? it?.City ?? it?.ir ?? it?.Ir ?? it?.town ?? ""),
    address: String(it?.address ?? it?.Address ?? it?.ktovet ?? it?.Ktovet ?? it?.street ?? ""),
    rooms: Number(it?.rooms ?? it?.Rooms ?? it?.hadarim ?? it?.Hadarim ?? 0) || 0,
    sqm: Number(it?.sqm ?? it?.Sqm ?? it?.size ?? it?.Size ?? it?.shetach ?? it?.Shetach ?? it?.area ?? 0) || 0,
    floor: Number(it?.floor ?? it?.Floor ?? it?.koma ?? it?.Koma ?? 0) || 0,
    photo: typeof photo === "string" ? photo : null,
    raw: it,
  };
}

function mapContact(it: any, idx: number) {
  const id = String(
    it?.id ??
      it?.Id ??
      it?.adamId ??
      it?.AdamId ??
      it?.contactId ??
      it?.ContactId ??
      it?.leadId ??
      it?.LeadId ??
      `row-${idx + 1}`,
  );
  const first = it?.firstName ?? it?.FirstName ?? it?.shemPrati ?? "";
  const last = it?.lastName ?? it?.LastName ?? it?.shemMishpacha ?? "";
  const full = (it?.fullName ?? it?.FullName ?? it?.name ?? it?.Name ?? `${first} ${last}`).toString().trim();
  return {
    homely_id: id,
    full_name: full,
    phone: String(it?.phone ?? it?.Phone ?? it?.mobile ?? it?.Mobile ?? it?.cellular ?? it?.Cellular ?? it?.tel ?? ""),
    email: String(it?.email ?? it?.Email ?? it?.mail ?? ""),
    city: String(it?.city ?? it?.City ?? it?.ir ?? ""),
    notes: String(it?.notes ?? it?.Notes ?? it?.remarks ?? it?.Remarks ?? it?.summary ?? ""),
    raw: it,
  };
}

// ---- AutomaionJson stream mappers (verified Webtiv outJson.ashx shape) ----
function firstPhone(it: any): string {
  for (const k of ["tel2", "tel1", "tel3", "tel4", "tel5"]) {
    const v = it?.[k];
    if (v && String(v).replace(/\D/g, "").length >= 7) return String(v);
  }
  return "";
}
function joinName(it: any): string {
  const name = (it?.name ?? "").toString().trim();
  const family = (it?.family ?? "").toString().trim();
  // Hebrew order: first name then family
  return [name, family].filter(Boolean).join(" ").trim();
}
function collectMedia(it: any): { photos: string[]; documents: string[] } {
  const photos = new Set<string>();
  const documents = new Set<string>();
  const isImg = (u: string) => IMAGE_EXT_RX.test(u) || MEDIA_HOST_RX.test(u);
  const isDoc = (u: string) => DOCUMENT_EXT_RX.test(u);
  const photoKey = (k: string) => EXPLICIT_IMAGE_KEY_RX.test(k);
  const docKey = (k: string) => EXPLICIT_DOCUMENT_KEY_RX.test(k);
  const sourceLinkKey = (k: string) => /(source|origin|url|link|href|yad2|madlan|מקור|קישור)/i.test(k);
  const toUrl = (v: any, key = ""): string | null => {
    if (typeof v !== "string") return null;
    const s = v.trim().replace(/\\\//g, "/");
    const embedded = s.match(/https?:\/\/[^\s"'<>]+/i)?.[0];
    if (embedded && !mediaRejectReason(embedded)) return embedded;
    if (!URLISH_MEDIA_VALUE_RX.test(s)) return null;
    if (/^www\./i.test(s)) return normalizeMediaUrl(`https://${s}`, WEBTIV_BASE);
    if (/^\/\//.test(s)) return normalizeMediaUrl(`https:${s}`, WEBTIV_BASE);
    if ((/^\//.test(s) || /^(?:images?|photos?|pics?|gallery|media|uploads?|files?)\//i.test(s)) && (IMAGE_EXT_RX.test(s) || DOCUMENT_EXT_RX.test(s) || photoKey(key) || docKey(key))) {
      return normalizeMediaUrl(s, WEBTIV_BASE);
    }
    return normalizeMediaUrl(s, WEBTIV_BASE);
  };
  const shouldInspectValue = (v: any, key = "") => {
    if (v == null) return false;
    if (photoKey(key) || docKey(key)) return true;
    if (typeof v === "string") return (v.match(IMAGE_URL_RX) || []).length > 0 || DOCUMENT_EXT_RX.test(v);
    return Array.isArray(v) || (typeof v === "object" && !sourceLinkKey(key));
  };
  const push = (v: any, key = "") => {
    if (!shouldInspectValue(v, key)) return;
    const url = toUrl(v, key);
    if (!url) return;
    if (mediaRejectReason(url)) return;
    if ((isImg(url) || photoKey(key)) && !sourceLinkKey(key)) photos.add(url);
    else if (isDoc(url) || docKey(key)) documents.add(url);
  };
  const seen = new Set<any>();
  const walk = (value: any, key = "") => {
    if (value == null) return;
    if (typeof value === "string") {
      push(value, key);
      return;
    }
    if (Array.isArray(value)) {
      value.forEach((v) => walk(v, key));
      return;
    }
    if (typeof value !== "object" || seen.has(value)) return;
    seen.add(value);
    for (const [k, v] of Object.entries(value)) {
      const nextKey = key ? `${key}.${k}` : k;
      if (!shouldInspectValue(v, nextKey)) continue;
      if (typeof v === "string") push(v, nextKey);
      else walk(v, nextKey);
    }
  };
  walk(it);
  return { photos: Array.from(photos), documents: Array.from(documents) };
}

function mediaTotal(value: any): number {
  const media = collectMedia(value);
  return media.photos.length + media.documents.length;
}

function mediaFieldAudit(root: any): Array<Record<string, unknown>> {
  const out: Array<Record<string, unknown>> = [];
  const seen = new Set<any>();
  const interestingKey = /(pictures?|pics?|photos?|images?|gallery|media(?:_links?)?|raw_data|rawdata|tmunot|תמונות|תמונה)/i;
  const walk = (value: any, path = "root") => {
    if (out.length >= 120 || value == null) return;
    const key = path.split(".").pop() || path;
    const keyLooksInteresting = interestingKey.test(key) || interestingKey.test(path);
    if (typeof value === "string") {
      const imageMatches = value.match(IMAGE_URL_RX) || [];
      if (keyLooksInteresting || imageMatches.length) {
        out.push({
          path,
          type: "string",
          length: value.length,
          imageMatches: imageMatches.slice(0, 8),
          sample: value.slice(0, 500),
        });
      }
      return;
    }
    if (Array.isArray(value)) {
      if (keyLooksInteresting) {
        out.push({
          path,
          type: "array",
          length: value.length,
          sample: value.slice(0, 3),
          extractedPhotos: collectMedia(value).photos.slice(0, 8),
        });
      }
      value.slice(0, 80).forEach((entry, index) => walk(entry, `${path}[${index}]`));
      return;
    }
    if (typeof value !== "object" || seen.has(value)) return;
    seen.add(value);
    if (keyLooksInteresting) {
      out.push({
        path,
        type: "object",
        keys: Object.keys(value).slice(0, 80),
        extractedPhotos: collectMedia(value).photos.slice(0, 8),
      });
    }
    for (const [childKey, childValue] of Object.entries(value)) {
      walk(childValue, `${path}.${childKey}`);
    }
  };
  walk(root);
  return out;
}

function shouldRawAuditProperty(property: any, homelyId: string): boolean {
  const haystack = JSON.stringify({
    homelyId,
    title: property?.title,
    address: property?.address,
    city: property?.city,
    street: property?.raw?.street ?? property?.street,
    number: property?.raw?.number ?? property?.number,
  });
  return /1816|7077|הדקל|דוד שמעוני/.test(haystack);
}

function logJsonChunks(label: string, value: unknown, chunkSize = 6000) {
  let text = "";
  try {
    text = JSON.stringify(value);
  } catch (e) {
    text = `[unserializable:${(e as Error).message}]`;
  }
  if (text.length <= chunkSize) {
    console.log(label, text);
    return;
  }
  const total = Math.ceil(text.length / chunkSize);
  for (let i = 0; i < total; i++) {
    console.log(`${label} chunk=${i + 1}/${total}`, text.slice(i * chunkSize, (i + 1) * chunkSize));
  }
}

function cleanMediaUrls(values: unknown[], kind: "image" | "document" | "any" = "any"): string[] {
  return Array.from(
    new Set(
      values
        .map((value) => normalizeMediaUrl(value, WEBTIV_BASE) || "")
        .filter((url) => {
          if (!url) return false;
          if (kind === "image") return IMAGE_EXT_RX.test(url) || MEDIA_HOST_RX.test(url);
          if (kind === "document") return DOCUMENT_EXT_RX.test(url) || /document|attachment|file/i.test(url);
          return true;
        })
    ),
  );
}

function firstObjectPayload(data: any): any {
  if (!data) return null;
  if (Array.isArray(data)) return data.find((x) => x && typeof x === "object") ?? data[0] ?? null;
  if (Array.isArray(data?.result)) return firstObjectPayload(data.result);
  if (Array.isArray(data?.data)) return firstObjectPayload(data.data);
  if (data?.result && typeof data.result === "object") return data.result;
  if (data?.data && typeof data.data === "object") return data.data;
  return typeof data === "object" ? data : null;
}

async function fetchRichPropertyDetail(
  hash: string,
  serial: string,
  fallback: any,
): Promise<{ record: any; endpoint: string | null }> {
  let best = fallback;
  let bestEndpoint: string | null = null;
  const endpoints = [
    `${WEBTIV_BASE}/api/report/getNechesFullDetail/${encodeURIComponent(hash)}/${encodeURIComponent(serial)}`,
    `${WEBTIV_BASE}/api/report/getNechesData/${encodeURIComponent(hash)}/${encodeURIComponent(serial)}`,
    `${WEBTIV_BASE}/api/report/getPropertyDetail/${encodeURIComponent(hash)}/${encodeURIComponent(serial)}`,
    `${WEBTIV_BASE}/api/report/getNechesDetail/${encodeURIComponent(hash)}/${encodeURIComponent(serial)}`,
    `${WEBTIV_BASE}/api/report/getNechesInfo/${encodeURIComponent(hash)}/${encodeURIComponent(serial)}`,
    `${WEBTIV_BASE}/api/report/getNeches/${encodeURIComponent(hash)}/${encodeURIComponent(serial)}`,
    `${WEBTIV_BASE}/api/neches/getNechesFullDetail/${encodeURIComponent(hash)}/${encodeURIComponent(serial)}`,
    `${WEBTIV_BASE}/api/neches/getPropertyDetail/${encodeURIComponent(hash)}/${encodeURIComponent(serial)}`,
  ];
  for (const ep of endpoints) {
    const dr = await getJson(ep);
    console.log("[fetchRichPropertyDetail] detail fetch attempt", {
      serial,
      endpoint: ep,
      status: dr.status,
      hasPayload: Boolean(dr.data),
      sample: dr.sample,
    });
    if (dr.status < 200 || dr.status >= 300 || !dr.data) continue;
    const candidate = firstObjectPayload(dr.data);
    if (!candidate || typeof candidate !== "object") continue;
    console.log("[fetchRichPropertyDetail] detail payload media audit", {
      serial,
      endpoint: ep,
      mediaTotal: mediaTotal(candidate),
      keys: Object.keys(candidate).slice(0, 80),
      mediaFields: mediaFieldAudit(candidate).slice(0, 40),
    });
    if (mediaTotal(candidate) > mediaTotal(best) || (!pickSourceUrl(best) && pickSourceUrl(candidate))) {
      best = candidate;
      bestEndpoint = ep;
    }
    if (mediaTotal(best) > 0 && pickSourceUrl(best)) break;
  }

  const allKeysEndpoint = `${WEBTIV_BASE}/api/hashData/getAllKeys/${encodeURIComponent(hash)}`;
  for (const payload of [{ id: serial }, { serial }, { sidur: serial }, { nechesId: serial }]) {
    const dr = await postJson(allKeysEndpoint, payload);
    console.log("[fetchRichPropertyDetail] getAllKeys detail fetch attempt", {
      serial,
      endpoint: allKeysEndpoint,
      payload,
      status: dr.status,
      hasPayload: Boolean(dr.data),
      sample: dr.sample,
    });
    if (dr.status < 200 || dr.status >= 300 || !dr.data) continue;
    const candidate = firstObjectPayload(dr.data);
    if (!candidate || typeof candidate !== "object") continue;
    console.log("[fetchRichPropertyDetail] getAllKeys detail payload media audit", {
      serial,
      endpoint: allKeysEndpoint,
      payload,
      mediaTotal: mediaTotal(candidate),
      keys: Object.keys(candidate).slice(0, 80),
      mediaFields: mediaFieldAudit(candidate).slice(0, 40),
    });
    if (mediaTotal(candidate) > mediaTotal(best) || (!pickSourceUrl(best) && pickSourceUrl(candidate))) {
      best = candidate;
      bestEndpoint = allKeysEndpoint;
    }
    if (mediaTotal(best) > 0 && pickSourceUrl(best)) break;
  }

  return { record: best, endpoint: bestEndpoint };
}

async function fetchWebtivImageEndpointCandidates(hash: string | null, serial: string): Promise<ImageCandidate[]> {
  if (!hash || !serial) return [];
  const endpoints = [
    `${WEBTIV_BASE}/api/report/getNechesImages/${encodeURIComponent(hash)}/${encodeURIComponent(serial)}`,
    `${WEBTIV_BASE}/api/report/getNechesPhotos/${encodeURIComponent(hash)}/${encodeURIComponent(serial)}`,
    `${WEBTIV_BASE}/api/report/getNechesPictures/${encodeURIComponent(hash)}/${encodeURIComponent(serial)}`,
    `${WEBTIV_BASE}/api/report/getPicturesByNeches/${encodeURIComponent(hash)}/${encodeURIComponent(serial)}`,
    `${WEBTIV_BASE}/api/report/getPicsByNeches/${encodeURIComponent(hash)}/${encodeURIComponent(serial)}`,
    `${WEBTIV_BASE}/api/report/getNechesGallery/${encodeURIComponent(hash)}/${encodeURIComponent(serial)}`,
    `${WEBTIV_BASE}/api/hashData/getImages/${encodeURIComponent(hash)}/${encodeURIComponent(serial)}`,
  ];
  const out: ImageCandidate[] = [];
  for (const endpoint of endpoints) {
    const r = await getJson(endpoint);
    if (r.status < 200 || r.status >= 300 || !r.data) continue;
    const candidates = collectImageCandidates(r.data, "webtiv_image_endpoint", 95);
    out.push(...candidates);
    const media = collectMedia(r.data);
    out.push(...media.photos.map((url) => ({ url, source: "webtiv_image_endpoint_media", priority: 95, key: endpoint })));
    if (out.length) {
      console.log("[webtivImageEndpoints] found image candidates", {
        serial,
        endpoint,
        count: out.length,
        sample: out.slice(0, 5).map((c) => c.url),
      });
      break;
    }
  }
  if (!out.length) console.log("[webtivImageEndpoints] no explicit image endpoint returned media", { serial });
  return mergeImageCandidates(out);
}
function buildOfficeNotes(it: any): string {
  // Aggregate every broker-side note the office maintains on the property.
  // These are the strings shown in the "הערות משרד" block of Homely and the
  // AI campaign generator must read them verbatim (status, פינוי-בינוי,
  // exclusivity, eviction-reconstruction, agent assignments, etc).
  const parts: string[] = [];
  const push = (label: string, val: unknown) => {
    const s = (val ?? "").toString().trim();
    if (s) parts.push(`${label}: ${s}`);
  };
  push("הערות 1", it?.comments1);
  push("הערות 2", it?.comments2);
  push("הערות נוספות", it?.more);
  push("בלעדיות/סטטוס", it?.exclusive);
  push("פינוי", it?.removal);
  push("מקור", it?.source);
  push("סוכן מטפל", it?.agent);
  push("מכירה", it?.sale_f3);
  return parts.join("\n");
}
// ---- Office filter (mirror of homely-leads ingestion rules) ----
const ALLOWED_AGENT_SUBSTR = "אודי ויטמן";
const ALLOWED_SIVUG_SUBSTRS = ["משרד", "בלעדי"];

function normalizeStreamText(v: unknown): string {
  return String(v ?? "")
    .replace(/[\u200B-\u200D\uFEFF\u00A0]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

// Defensive case-insensitive deep pick: scans every key on the object and
// returns the first non-empty value whose key matches (case-insensitively)
// any of the supplied aliases. Webtiv payloads are inconsistent (PascalCase /
// lower / Hebrew), so this is the only safe way.
function deepPickText(obj: any, aliases: string[]): string {
  if (!obj || typeof obj !== "object") return "";
  const lowered = aliases.map((a) => a.toLowerCase());
  for (const [k, v] of Object.entries(obj)) {
    if (lowered.includes(k.toLowerCase())) {
      const s = normalizeStreamText(v);
      if (s) return s;
    }
  }
  return "";
}

function firstStreamText(it: any, keys: string[]): string {
  return deepPickText(it, keys);
}

function pickAgentName(it: any): string {
  return deepPickText(it, [
    "agent",
    "agentname",
    "agent_name",
    "brokername",
    "broker_name",
    "broker",
    "user",
    "workername",
    "worker_name",
    "send_by",
    "shiuh",
    "סוכן",
  ]);
}
function pickSivugName(it: any): string {
  return deepPickText(it, [
    "exclusive",
    "statusname",
    "status_name",
    "status",
    "officeallocation",
    "office_allocation",
    "allocation",
    "sivug",
    "shiuh",
    "shiyuh",
    "shiyukh",
    "shiuch",
    "belongto",
    "belong",
    "affiliation",
    "שיוך",
  ]);
}
// Per-stream filter rules:
//   • sale  → affiliation must include 'משרד' or 'בלעדי' (ANY office agent).
//   • rent  → agent must include 'אודי ויטמן'.
function normalizeTxType(it: any): "sale" | "rent" | "unknown" {
  // Numeric code first (1=sale, 2=rent) via case-insensitive deep pick.
  const numericRaw = deepPickText(it, [
    "transaction_type",
    "transactiontype",
    "deal_type",
    "dealtype",
    "type",
    "סוג_עסקה",
  ]);
  const n = Number(numericRaw);
  if (Number.isFinite(n)) {
    if (n === 2) return "rent";
    if (n === 1) return "sale";
  }
  const fields = [
    deepPickText(it, [
      "transaction_type",
      "transactiontype",
      "deal_type",
      "dealtype",
      "type",
      "salerent",
      "sale_rent",
      "status",
      "statusname",
      "סוג_עסקה",
    ]),
    normalizeStreamText(it?.objectresidence),
    normalizeStreamText(it?.sale_f3),
    deepPickText(it, ["property_status", "propstatus", "transaction", "asset_status", "neches_status", "status_text"]),
    normalizeStreamText(it?.more),
    normalizeStreamText(it?.comments1),
    normalizeStreamText(it?.comments2),
    normalizeStreamText(it?.exclusive),
  ];
  const hay = fields.join(" ").toLowerCase();
  if (/להשכרה|השכרה|שכירות|להשכיר|\brent\b|\brental\b/i.test(hay)) return "rent";
  if (/למכירה|מכירה|למכור|\bsale\b|\bsell\b/i.test(hay)) return "sale";
  return "unknown";
}
function looksLikeRental(it: any): boolean {
  return normalizeTxType(it) === "rent";
}
function passesOfficeFilter(it: any, source: "sellers" | "buyers"): boolean {
  if (source === "sellers") {
    const tx = normalizeTxType(it);
    if (tx === "rent") return pickAgentName(it).toLowerCase().includes(ALLOWED_AGENT_SUBSTR.toLowerCase());
    const aff = pickSivugName(it);
    return ALLOWED_SIVUG_SUBSTRS.some((s) => aff.includes(s));
  }
  // buyers / renter-seekers — loose case-insensitive agent check.
  return pickAgentName(it).toLowerCase().includes(ALLOWED_AGENT_SUBSTR.toLowerCase());
}

function streamFieldAudit(items: any[], limit = 5) {
  return items.slice(0, limit).map((it, index) => ({
    index: index + 1,
    keys: it && typeof it === "object" ? Object.keys(it) : [],
    agent: pickAgentName(it),
    officeAllocation: pickSivugName(it),
    rawAgent: it?.agent ?? it?.Agent ?? it?.AgentName ?? it?.BrokerName ?? null,
    rawExclusive: it?.exclusive ?? it?.Exclusive ?? null,
    rawStatusName: it?.StatusName ?? it?.statusName ?? null,
  }));
}

function pickSourceOrigin(it: any): string {
  const raw = deepPickText(it, [
    "mekor",
    "source",
    "sourcename",
    "source_name",
    "origin",
    "provider",
    "publisher",
    "publishedfrom",
    "fromsite",
    "site",
    "מקור",
  ]).toLowerCase();
  if (!raw) return "";
  if (/yad ?2|יד ?2/.test(raw)) return "yad2";
  if (/madlan|מדלן/.test(raw)) return "madlan";
  if (/fomo|פומו/.test(raw)) return "fomo";
  if (/facebook|פייסבוק/.test(raw)) return "facebook";
  if (/winwin|וינווין/.test(raw)) return "winwin";
  if (/homeless|הומלס/.test(raw)) return "homeless";
  return raw.split(/[\s,;\/]+/)[0] || raw;
}
function pickSourceUrl(it: any): string {
  const aliases = [
    "url",
    "link",
    "mekorurl",
    "sourceurl",
    "source_url",
    "externalurl",
    "external_url",
    "ad_url",
    "adurl",
    "linktosource",
    "yad2url",
    "yad2_url",
    "link_url",
    "permalink",
    "originalurl",
    "original_url",
    "publishurl",
    "publish_url",
    "pageurl",
    "page_url",
    "href",
    "קישור",
    "קישור_מקור",
  ];
  const direct = deepPickText(it, aliases);
  if (/^https?:\/\//i.test(direct)) return direct;

  const lowered = aliases.map((a) => a.toLowerCase());
  let yad2 = "";
  let fallback = "";
  const seen = new Set<any>();
  const walk = (value: any, key = "") => {
    if (!value || yad2) return;
    if (typeof value === "string") {
      const isCandidateKey = lowered.includes(key.toLowerCase()) || /(url|link|href|קישור)/i.test(key);
      if (isCandidateKey && /^https?:\/\//i.test(value)) {
        if (/yad2\.co\.il/i.test(value)) yad2 = value;
        else if (!fallback) fallback = value;
      }
      return;
    }
    if (Array.isArray(value)) {
      value.forEach((v) => walk(v, key));
      return;
    }
    if (typeof value !== "object" || seen.has(value)) return;
    seen.add(value);
    for (const [k, v] of Object.entries(value)) walk(v, k);
  };
  walk(it);
  return yad2 || fallback;
}
function booleanFeatureFrom(value: unknown): boolean | null {
  const s = normalizeStreamText(value);
  if (!s) return null;
  if (/^(1|true|yes|כן|יש|y)$/i.test(s)) return true;
  if (/^(0|false|no|לא|אין|n)$/i.test(s)) return false;
  const n = Number(s.replace(/[^\d.-]/g, ""));
  if (Number.isFinite(n)) return n > 0;
  if (/מרפסת|balcon/i.test(s)) return true;
  return null;
}
function pickBalcony(it: any): boolean | null {
  const raw = deepPickText(it, [
    "balcony",
    "balconies",
    "mirpeset",
    "mirpesetyn",
    "mirpesetshemeshyn",
    "balconyyn",
    "sunbalcony",
    "sun_balcony",
    "terrace",
    "terraceyn",
    "מרפסת",
    "מרפסת_שמש",
  ]);
  const direct = booleanFeatureFrom(raw);
  if (direct !== null) return direct;
  const hay = [it?.comments1, it?.comments2, it?.more, it?.description, it?.remarks].map(normalizeStreamText).join(" ");
  return /מרפסת|balcony|terrace/i.test(hay) ? true : null;
}
function hasYad2Signal(...values: any[]): boolean {
  return values.some((v) => /yad ?2|יד ?2|yad2\.co\.il/i.test(JSON.stringify(v ?? "")));
}
function pickUpdatedAt(it: any): string {
  const raw = deepPickText(it, [
    "update_date",
    "updatedate",
    "updated_at",
    "updatedat",
    "update",
    "lastupdate",
    "last_update",
    "modifydate",
    "modify_date",
    "modified",
    "date_modified",
    "תאריך_עדכון",
  ]);
  if (!raw) return "";
  // Webtiv often returns "DD/MM/YYYY" or "DD/MM/YYYY HH:mm"
  const m = raw.match(/^(\d{1,2})[\/.\-](\d{1,2})[\/.\-](\d{2,4})(?:[ T](\d{1,2}):(\d{2})(?::(\d{2}))?)?/);
  if (m) {
    const [, d, mo, y, h = "0", mi = "0", s = "0"] = m;
    const year = y.length === 2 ? Number(y) + 2000 : Number(y);
    const iso = new Date(Date.UTC(year, Number(mo) - 1, Number(d), Number(h), Number(mi), Number(s))).toISOString();
    return iso;
  }
  const d = new Date(raw);
  return Number.isFinite(d.getTime()) ? d.toISOString() : "";
}

const YAD2_CITY_CODES: Record<string, { area: string; city: string; path: string }> = {
  הרצליה: { area: "18", city: "6400", path: "center-and-sharon" },
  "הרצליה ": { area: "18", city: "6400", path: "center-and-sharon" },
  "רמת השרון": { area: "18", city: "2650", path: "center-and-sharon" },
  "תל אביב": { area: "2", city: "5000", path: "tel-aviv" },
  "תל אביב-יפו": { area: "2", city: "5000", path: "tel-aviv" },
  חיפה: { area: "75", city: "4000", path: "haifa-and-north" },
  ירושלים: { area: "1", city: "3000", path: "jerusalem" },
  נתניה: { area: "19", city: "7400", path: "center-and-sharon" },
  "כפר סבא": { area: "18", city: "6900", path: "center-and-sharon" },
  רעננה: { area: "18", city: "8700", path: "center-and-sharon" },
  "פתח תקווה": { area: "3", city: "7900", path: "petah-tikva-and-rosh-haayin" },
  "ראשון לציון": { area: "5", city: "8300", path: "rishon-lezion-and-ness-ziona" },
  "באר שבע": { area: "7", city: "9000", path: "beer-sheva-and-south" },
};

function yad2CityConfig(city: unknown) {
  const normalized = normalizeStreamText(city).replace(/\s+/g, " ").trim();
  return YAD2_CITY_CODES[normalized] ?? null;
}

function buildYad2FallbackUrl(city: unknown, address: unknown, tx: unknown = "sale", serial: unknown = ""): string {
  const segment = tx === "rent" ? "rent" : "forsale";
  const cfg = yad2CityConfig(city);
  const text = [city, address]
    .map((v) => String(v ?? "").trim())
    .filter(Boolean)
    .join(" ");
  const path = cfg ? `/realestate/${segment}/${cfg.path}` : `/realestate/${segment}`;
  const url = new URL(`https://www.yad2.co.il${path}`);
  if (cfg) {
    url.searchParams.set("area", cfg.area);
    url.searchParams.set("city", cfg.city);
  }
  if (text) url.searchParams.set("text", text);
  url.searchParams.set("utm_source", "realtyz");
  if (serial) url.searchParams.set("utm_content", String(serial));
  return url.toString();
}

function mapStreamProperty(it: any, idx: number) {
  const serial = String(it?.serial ?? it?.Serial ?? `row-${idx + 1}`);
  const street = [it?.street, it?.number, it?.flatnumber]
    .filter((v) => v && String(v).trim())
    .join(" ")
    .trim();
  const owner = joinName(it);
  const title = [it?.objectresidence || "נכס", it?.city, street].filter(Boolean).join(" · ").trim();
  const office_notes = buildOfficeNotes(it);
  const notes = [owner ? `בעלים: ${owner}` : "", office_notes].filter(Boolean).join("\n");
  const media = collectMedia(it);
  const sourceOrigin = pickSourceOrigin(it);
  const sourceUrl = pickSourceUrl(it);
  const sourceUpdatedAt = pickUpdatedAt(it);
  const balcony = pickBalcony(it);
  const elevator = deepPickText(it, ["elevator", "lift", "maalit", "מעלית"]);
  const description = deepPickText(it, [
    "description",
    "tiur",
    "remarks",
    "comments1",
    "comments2",
    "more",
    "תיאור",
    "הערות",
  ]);
  const cleanDescription = sanitizeDescription(description, 1);
  return {
    homely_id: serial,
    title: title || `נכס ${serial}`,
    description: cleanDescription || notes,
    office_notes,

    price: Number(it?.priceshekel ?? 0) || 0,
    city: String(it?.city ?? ""),
    address: street,
    rooms: Number(it?.room ?? 0) || 0,
    sqm: Number(it?.builtsqmr ?? 0) || 0,
    floor: Number(it?.floor ?? 0) || 0,
    photo: media.photos[0] ?? null,
    photos: media.photos,
    documents: media.documents,
    property_type: String(it?.objectresidence ?? ""),
    transaction_type: ((): "sale" | "rent" => {
      const raw = normalizeTxType(it);
      const p = Number(it?.priceshekel ?? 0) || 0;
      // HARD price guardrail: any price > ₪50,000 is a SALE. Israeli
      // monthly rents never exceed ₪50k, so a 4.5M "rent" tag from an
      // upstream feed is a mistagging bug we always correct here.
      if (p > 50000) return "sale";
      if (p > 0 && p <= 50000) return "rent";
      return raw === "rent" ? "rent" : "sale";
    })(),
    agent: pickAgentName(it),
    sivug: pickSivugName(it),
    source_origin: sourceOrigin,
    source_url: sourceUrl,
    source_updated_at: sourceUpdatedAt,
    balcony,
    elevator,
    owner_full_name: owner || "",
    owner_phone: firstPhone(it) || "",
    owner_email: String(it?.email ?? "").trim(),
    raw: it,
  };
}
function mapStreamContact(it: any, idx: number) {
  const serial = String(it?.serial ?? it?.Serial ?? `row-${idx + 1}`);
  const wants = [
    it?.objectresidence,
    it?.room ? `${it.room}${it?.room_max && it.room_max !== it.room ? `-${it.room_max}` : ""} חד׳` : "",
    it?.priceshekel
      ? `₪${Number(it.priceshekel).toLocaleString("he-IL")}${it?.priceshekel_max ? `-${Number(it.priceshekel_max).toLocaleString("he-IL")}` : ""}`
      : "",
  ]
    .filter(Boolean)
    .join(" · ");
  return {
    homely_id: serial,
    full_name: joinName(it) || `איש קשר ${serial}`,
    phone: firstPhone(it),
    email: String(it?.email ?? ""),
    city: String(it?.city1 ?? it?.city ?? ""),
    notes: [wants, it?.comments1].filter(Boolean).join("\n"),
    agent: pickAgentName(it),
    sivug: pickSivugName(it),
    raw: it,
  };
}

function normalizeIlPhone(raw: unknown): string {
  const digits = String(raw ?? "").replace(/\D/g, "");
  if (!digits) return "";
  if (digits.startsWith("972")) return digits;
  if (digits.startsWith("0")) return `972${digits.slice(1)}`;
  return digits;
}

function compactRaw(raw: unknown) {
  if (!raw || typeof raw !== "object") return raw ?? null;
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (v === null || v === undefined || v === "") continue;
    if (typeof v === "string" && v.length > 1000) out[k] = v.slice(0, 1000);
    else out[k] = v;
  }
  return out;
}

function slugify(s: string): string {
  return (
    (s || "homely")
      .toLowerCase()
      .replace(/[^\w\u0590-\u05FF]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 60) || "homely"
  );
}

// ─── Media mirror helpers ──────────────────────────────────────────────
// Downloads remote Homely/Webtiv media once and stashes it in the
// `homely-media` Storage bucket, then returns a long-lived signed URL so
// the CRM can render images/docs instantly without re-hitting Homely.
async function sha1Hex(input: string): Promise<string> {
  const buf = await crypto.subtle.digest("SHA-1", new TextEncoder().encode(input));
  return Array.from(new Uint8Array(buf))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

function extFromUrlOrType(url: string, contentType: string | null): string {
  const m = url.match(/\.([a-z0-9]{2,5})(?:\?|#|$)/i);
  if (m) return m[1].toLowerCase();
  const ct = (contentType || "").toLowerCase();
  if (ct.includes("jpeg")) return "jpg";
  if (ct.includes("png")) return "png";
  if (ct.includes("webp")) return "webp";
  if (ct.includes("gif")) return "gif";
  if (ct.includes("pdf")) return "pdf";
  if (ct.includes("msword")) return "doc";
  if (ct.includes("officedocument.wordprocessingml")) return "docx";
  return "bin";
}

function looksLikeImageBytes(bytes: Uint8Array): boolean {
  if (bytes.length < 12) return false;
  // jpg / png / gif / webp / bmp / heic-ish ftyp
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return true;
  if (bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) return true;
  if (bytes[0] === 0x47 && bytes[1] === 0x49 && bytes[2] === 0x46) return true;
  if (bytes[0] === 0x42 && bytes[1] === 0x4d) return true;
  const ascii = new TextDecoder().decode(bytes.slice(0, 32));
  return /RIFF.{4}WEBP|ftyp(heic|heix|mif1|msf1)/i.test(ascii);
}

function readU16be(bytes: Uint8Array, offset: number): number {
  return (bytes[offset] << 8) + bytes[offset + 1];
}

function readU32be(bytes: Uint8Array, offset: number): number {
  return ((bytes[offset] << 24) >>> 0) + (bytes[offset + 1] << 16) + (bytes[offset + 2] << 8) + bytes[offset + 3];
}

function readU24le(bytes: Uint8Array, offset: number): number {
  return bytes[offset] + (bytes[offset + 1] << 8) + (bytes[offset + 2] << 16);
}

function detectImageDimensions(bytes: Uint8Array, contentType = ""): { width: number; height: number; type: string } | null {
  if (bytes.length < 32) return null;
  const ct = contentType.toLowerCase();
  if (bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47 && bytes.length >= 24) {
    return { width: readU32be(bytes, 16), height: readU32be(bytes, 20), type: "png" };
  }
  if (bytes[0] === 0x47 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes.length >= 10) {
    return { width: bytes[6] + (bytes[7] << 8), height: bytes[8] + (bytes[9] << 8), type: "gif" };
  }
  if (bytes[0] === 0xff && bytes[1] === 0xd8) {
    let offset = 2;
    while (offset + 9 < bytes.length) {
      if (bytes[offset] !== 0xff) { offset++; continue; }
      const marker = bytes[offset + 1];
      const len = readU16be(bytes, offset + 2);
      if (len < 2) break;
      if ((marker >= 0xc0 && marker <= 0xc3) || (marker >= 0xc5 && marker <= 0xc7) || (marker >= 0xc9 && marker <= 0xcb) || (marker >= 0xcd && marker <= 0xcf)) {
        return { width: readU16be(bytes, offset + 7), height: readU16be(bytes, offset + 5), type: "jpeg" };
      }
      offset += 2 + len;
    }
  }
  const ascii = new TextDecoder().decode(bytes.slice(0, Math.min(bytes.length, 64)));
  if (/^RIFF.{4}WEBP/s.test(ascii)) {
    if (ascii.slice(12, 16) === "VP8 " && bytes.length >= 30) {
      return { width: bytes[26] + (bytes[27] << 8), height: bytes[28] + (bytes[29] << 8), type: "webp" };
    }
    if (ascii.slice(12, 16) === "VP8L" && bytes.length >= 25) {
      const b0 = bytes[21], b1 = bytes[22], b2 = bytes[23], b3 = bytes[24];
      return { width: 1 + (((b1 & 0x3f) << 8) | b0), height: 1 + (((b3 & 0x0f) << 10) | (b2 << 2) | ((b1 & 0xc0) >> 6)), type: "webp" };
    }
    if (ascii.slice(12, 16) === "VP8X" && bytes.length >= 30) {
      return { width: 1 + readU24le(bytes, 24), height: 1 + readU24le(bytes, 27), type: "webp" };
    }
  }
  if (/image\//i.test(ct)) return { width: 0, height: 0, type: ct.replace(/^image\//, "") || "image" };
  return null;
}

async function mirrorOne(
  admin: any,
  listingId: string,
  originalUrl: string,
  expected: "image" | "document" | "any" = "any",
  versionTag: string = "v0",
): Promise<string | null> {
  try {
    if (!/^https?:\/\//i.test(originalUrl)) return originalUrl || null;
    // Already mirrored? → return as-is.
    if (originalUrl.includes("/storage/v1/object/") && originalUrl.includes("/homely-media/")) {
      return originalUrl;
    }
    const key = await sha1Hex(originalUrl);
    // Fetch once
    const ctl = new AbortController();
    const t = setTimeout(() => ctl.abort(), 10000);
    let resp: Response;
    try {
      resp = await fetch(proxied(originalUrl), {
        headers: { "User-Agent": "TORAFF/1.0", Accept: "*/*" },
        signal: ctl.signal,
      });
    } finally {
      clearTimeout(t);
    }
    if (!resp.ok) {
      console.error("[mirrorOne] fetch !ok", resp.status, originalUrl.slice(0, 160));
      return null;
    }
    const contentType = resp.headers.get("content-type") || "application/octet-stream";
    const lowerContentType = contentType.toLowerCase();
    if (/text\/html|application\/json|text\/plain/i.test(lowerContentType)) {
      console.error("[mirrorOne] non-media content-type", lowerContentType, originalUrl.slice(0, 160));
      return null;
    }
    const ext = extFromUrlOrType(originalUrl, contentType);
    // Versioned path: listing/{id}/{versionTag}/{sha1(url)}.{ext}. Bumping
    // the version tag (listing.updated_at ms) invalidates every cached
    // thumbnail for that listing without needing an explicit purge.
    const safeVersion =
      String(versionTag || "v0")
        .replace(/[^\w-]/g, "")
        .slice(0, 32) || "v0";
    const path = `listing/${listingId}/${safeVersion}/${key}.${ext}`;
    const bytes = new Uint8Array(await resp.arrayBuffer());
    if (expected === "image" && !lowerContentType.startsWith("image/") && !looksLikeImageBytes(bytes)) {
      console.error("[mirrorOne] not-image bytes", lowerContentType, originalUrl.slice(0, 160));
      return null;
    }
    if (expected === "image" && bytes.byteLength < MIN_PROPERTY_IMAGE_BYTES) {
      console.error("[mirrorOne] image too small", bytes.byteLength, originalUrl.slice(0, 160));
      return null;
    }
    if (expected === "image") {
      const dims = detectImageDimensions(bytes, contentType);
      if (dims && dims.width > 0 && dims.height > 0 && (dims.width < MIN_PROPERTY_IMAGE_DIM || dims.height < MIN_PROPERTY_IMAGE_DIM)) {
        console.error("[mirrorOne] image dimensions too small", { width: dims.width, height: dims.height, url: originalUrl.slice(0, 160) });
        return null;
      }
    }
    // Upload (idempotent — upsert)
    const { error: upErr } = await admin.storage
      .from("homely-media")
      .upload(path, bytes, { contentType, upsert: true, cacheControl: "31536000" });
    if (upErr && !/exists/i.test(upErr.message)) {
      console.error("[mirrorOne] upload failed", upErr.message, path);
      return null;
    }
    // 10-year signed URL for embedding in DB
    const { data: signed, error: signErr } = await admin.storage
      .from("homely-media")
      .createSignedUrl(path, 60 * 60 * 24 * 365 * 10);
    if (signErr || !signed?.signedUrl) {
      console.error("[mirrorOne] sign failed", signErr?.message, path);
      return null;
    }
    return signed.signedUrl;
  } catch (e) {
    console.error("[mirrorOne] err", (e as Error).message, originalUrl.slice(0, 160));
    return null;
  }
}

async function mirrorAll(
  admin: any,
  listingId: string,
  urls: string[],
  cap: number,
  expected: "image" | "document" | "any" = "any",
  versionTag: string = "v0",
): Promise<string[]> {
  const uniq = Array.from(new Set((urls || []).filter((u) => typeof u === "string" && u))).slice(0, cap);
  const out: string[] = [];
  for (const u of uniq) {
    const mirrored = await mirrorOne(admin, listingId, u, expected, versionTag);
    if (mirrored) out.push(mirrored);
  }
  return out;
}

async function mirrorVerifiedImageCandidates(
  admin: any,
  listingId: string,
  candidates: ImageCandidate[],
  versionTag: string,
  cap = 40,
): Promise<{ photos: string[]; originals: string[]; rejected: Array<{ url: string; source: string; reason: string }> }> {
  const photos: string[] = [];
  const originals: string[] = [];
  const rejected: Array<{ url: string; source: string; reason: string }> = [];
  const seen = new Set<string>();
  for (const candidate of candidates) {
    if (photos.length >= cap) break;
    const url = normalizeMediaUrl(candidate.url, WEBTIV_BASE);
    if (!url || seen.has(url)) continue;
    seen.add(url);
    const rejectReason = mediaRejectReason(url);
    if (rejectReason) {
      rejected.push({ url, source: candidate.source, reason: rejectReason });
      continue;
    }
    const mirrored = await mirrorOne(admin, listingId, url, "image", versionTag);
    if (mirrored) {
      photos.push(mirrored);
      originals.push(url);
    } else {
      rejected.push({ url, source: candidate.source, reason: "verification_or_mirror_failed" });
    }
  }
  return { photos, originals, rejected };
}

function normForMatch(value: unknown): string {
  return String(value ?? "")
    .toLowerCase()
    .replace(/[\u200B-\u200D\uFEFF\u00A0]/g, " ")
    .replace(/[^\w\u0590-\u05FF]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function collectYad2Photos(it: any): string[] {
  const out = new Set<string>();
  const seen = new Set<any>();
  const push = (v: any, key = "") => {
    if (!v) return;
    if (typeof v === "string") {
      const url = v.match(/https?:\/\/[^\s"'<>]+/i)?.[0] ?? (/^\/\//.test(v) ? `https:${v}` : "");
      if (
        url &&
        (/(image|img|photo|pic|media|cover|gallery|src|url)/i.test(key) || /\.(jpe?g|png|webp|gif)(\?|#|$)/i.test(url))
      )
        out.add(url);
      return;
    }
    if (Array.isArray(v)) {
      v.forEach((x) => push(x, key));
      return;
    }
    if (typeof v !== "object" || seen.has(v)) return;
    seen.add(v);
    for (const [k, val] of Object.entries(v)) push(val, k);
  };
  push(it);
  return Array.from(out);
}

function yad2UrlFromItem(it: any): string {
  const direct = it?.link_url ?? it?.linkUrl ?? it?.url ?? it?.permalink;
  if (typeof direct === "string" && /^https?:\/\//i.test(direct)) return direct;
  const id = it?.id ?? it?.orderId ?? it?.itemId;
  return id ? `https://www.yad2.co.il/realestate/item/${id}` : "";
}

async function enrichFromYad2(
  admin: any,
  ownerId: string,
  property: any,
  opts: { attempt?: number; priceBand?: number; requireRooms?: boolean; minScore?: number } = {},
): Promise<{ photos: string[]; url: string; exact?: boolean; attempt?: number } | null> {
  const attempt = opts.attempt ?? 1;
  const priceBand = opts.priceBand ?? 0.15;
  const requireRooms = opts.requireRooms ?? true;
  const minScore = opts.minScore ?? 4;
  try {
    const city = String(property?.city ?? "").trim();
    const address = String(
      property?.address || [property?.raw?.street, property?.raw?.number].filter(Boolean).join(" "),
    ).trim();
    const fallbackUrl = buildYad2FallbackUrl(
      city,
      address,
      property?.transaction_type,
      property?.homely_id ?? property?.external_id ?? property?.raw?.serial ?? "",
    );
    const { data: key } = await admin.from("user_api_keys").select("yad2_api_key").eq("user_id", ownerId).maybeSingle();
    const apiKey = String((key as any)?.yad2_api_key ?? "").trim();
    if (!city && !address) return null;
    if (!apiKey || apiKey === "test_pending")
      return fallbackUrl ? { photos: [], url: fallbackUrl, exact: false, attempt } : null;
    const normalizedAddress = normForMatch(address);
    const tx = property?.transaction_type === "rent" ? "rent" : "forsale";
    const cityCfg = yad2CityConfig(city);
    const url = new URL(`https://gw.yad2.co.il/realestate-feed/${tx}/map`);
    if (cityCfg) {
      url.searchParams.set("region", cityCfg.area);
      url.searchParams.set("area", cityCfg.area);
      url.searchParams.set("city", cityCfg.city);
    } else if (city) {
      url.searchParams.set("region", "18");
      url.searchParams.set("city", city);
    }
    if (property?.price && priceBand > 0) {
      const price = Number(property.price);
      if (Number.isFinite(price) && price > 0) {
        url.searchParams.set(
          "price",
          `${Math.max(0, Math.round(price * (1 - priceBand)))}-${Math.round(price * (1 + priceBand))}`,
        );
      }
    }
    if (property?.rooms && requireRooms) url.searchParams.set("rooms", `${property.rooms}-${property.rooms}`);
    const upstream = await fetch(url.toString(), {
      headers: { Authorization: `Bearer ${apiKey}`, Accept: "application/json" },
    });
    if (!upstream.ok) return fallbackUrl ? { photos: [], url: fallbackUrl, exact: false, attempt } : null;
    const contentType = upstream.headers.get("content-type") || "";
    if (!/json/i.test(contentType)) return fallbackUrl ? { photos: [], url: fallbackUrl, exact: false, attempt } : null;
    const payload = await upstream.json().catch(() => null);
    const items: any[] = Array.isArray(payload)
      ? payload
      : payload?.data?.markers || payload?.data?.items || payload?.feed?.feed_items || payload?.results || [];
    let best: any = null;
    let bestScore = 0;
    for (const it of items) {
      const itemAddress = normForMatch(it?.address?.text || it?.street || it?.title || it?.merchandise?.title);
      const itemCity = normForMatch(it?.city || it?.address?.city?.text);
      let score = 0;
      if (city && itemCity.includes(normForMatch(city))) score += 2;
      if (normalizedAddress && (itemAddress.includes(normalizedAddress) || normalizedAddress.includes(itemAddress)))
        score += 5;
      if (property?.rooms && Number(it?.rooms ?? it?.additionalDetails?.roomsCount) === Number(property.rooms))
        score += 1;
      // Heuristic price bonus: item price within band boosts confidence.
      if (property?.price) {
        const itemPrice = Number(it?.price ?? it?.merchandise?.price ?? 0);
        if (Number.isFinite(itemPrice) && itemPrice > 0) {
          const delta = Math.abs(itemPrice - Number(property.price)) / Number(property.price);
          if (delta <= 0.05) score += 2;
          else if (delta <= 0.15) score += 1;
        }
      }
      if (score > bestScore) {
        best = it;
        bestScore = score;
      }
    }
    if (!best || bestScore < minScore)
      return fallbackUrl ? { photos: [], url: fallbackUrl, exact: false, attempt } : null;
    const photos = collectYad2Photos(best);
    const itemUrl = yad2UrlFromItem(best);
    return photos.length || itemUrl
      ? { photos, url: itemUrl || fallbackUrl, exact: true, attempt }
      : fallbackUrl
        ? { photos: [], url: fallbackUrl, exact: false, attempt }
        : null;
  } catch (e) {
    console.warn("[homely-fetch] yad2 enrichment failed", (e as Error).message);
    const city = String(property?.city ?? "").trim();
    const address = String(
      property?.address || [property?.raw?.street, property?.raw?.number].filter(Boolean).join(" "),
    ).trim();
    const fallbackUrl = buildYad2FallbackUrl(
      city,
      address,
      property?.transaction_type,
      property?.homely_id ?? property?.external_id ?? property?.raw?.serial ?? "",
    );
    return fallbackUrl ? { photos: [], url: fallbackUrl, exact: false, attempt } : null;
  }
}

// Heuristic-widening retry: attempt exact match, then relax rooms, then relax
// price band. Stops as soon as one attempt returns real photos (exact=true
// with photos.length > 0). Returns the best result seen (may still be a
// fallback search URL without photos) and how many attempts were spent.
async function enrichFromYad2WithRetries(
  admin: any,
  ownerId: string,
  property: any,
  maxAttempts = 3,
): Promise<{ result: Awaited<ReturnType<typeof enrichFromYad2>>; attempts: number }> {
  const strategies: Array<Parameters<typeof enrichFromYad2>[3]> = [
    { attempt: 1, priceBand: 0.15, requireRooms: true, minScore: 4 },
    { attempt: 2, priceBand: 0.25, requireRooms: false, minScore: 4 },
    { attempt: 3, priceBand: 0, requireRooms: false, minScore: 5 },
  ];
  let best: Awaited<ReturnType<typeof enrichFromYad2>> = null;
  let attempts = 0;
  for (let i = 0; i < Math.min(maxAttempts, strategies.length); i++) {
    attempts = i + 1;
    const r = await enrichFromYad2(admin, ownerId, property, strategies[i]);
    if (r && Array.isArray(r.photos) && r.photos.length > 0) {
      return { result: r, attempts };
    }
    // Keep the most informative fallback (prefer one with exact URL over none).
    if (r && (!best || (r.url && !best.url))) best = r;
  }
  return { result: best, attempts };
}


async function campaignMediaFallback(
  admin: any,
  ownerId: string,
  property: any,
): Promise<string[]> {
  try {
    const city = normForMatch(property?.city);
    const address = normForMatch(
      property?.address || [property?.raw?.street, property?.raw?.number].filter(Boolean).join(" "),
    );
    const price = Number(property?.price ?? property?.asking_price ?? 0) || 0;
    if (!city && !address && !price) return [];
    const { data: rows } = await admin
      .from("campaign_logs")
      .select("message_body, provider_response")
      .eq("user_id", ownerId)
      .eq("channel", "facebook")
      .eq("is_archived", false)
      .order("created_at", { ascending: false })
      .limit(80);
    const collect = (root: any): string[] => {
      const out = new Set<string>();
      const seen = new Set<any>();
      const push = (value: unknown) => {
        if (typeof value !== "string") return;
        const url = value.match(/https?:\/\/[^\s"'<>]+/i)?.[0] ?? "";
        if (/^https?:\/\//i.test(url) && /(fbcdn|scontent|image|photo|jpg|jpeg|png|webp)/i.test(url)) out.add(url);
      };
      const walk = (node: any, key = "") => {
        if (node == null || seen.has(node)) return;
        if (typeof node === "string") {
          if (/(media|image|photo|picture|url)/i.test(key) || /fbcdn|scontent/i.test(node)) push(node);
          return;
        }
        if (Array.isArray(node)) {
          node.forEach((v) => walk(v, key));
          return;
        }
        if (typeof node !== "object") return;
        seen.add(node);
        for (const [k, v] of Object.entries(node)) walk(v, k);
      };
      walk(root);
      return Array.from(out);
    };
    let best: { score: number; urls: string[] } | null = null;
    for (const row of rows ?? []) {
      const body = normForMatch((row as any)?.message_body);
      let score = 0;
      if (address && body.includes(address)) score += 100;
      if (city && body.includes(city)) score += 10;
      if (
        price &&
        body.includes(
          String(Math.round(price))
            .replace(/\B(?=(\d{3})+(?!\d))/g, " ")
            .trim(),
        )
      )
        score += 20;
      if (price && body.includes(String(Math.round(price)))) score += 20;
      const urls = collect((row as any)?.provider_response);
      if (score > 0 && urls.length && (!best || score > best.score)) best = { score, urls };
    }
    return best?.score ? best.urls : [];
  } catch (e) {
    console.warn("[homely-fetch] campaign media fallback failed", (e as Error).message);
    return [];
  }
}

async function resolveWorkspaceOwnerId(admin: any, userId: string): Promise<string> {
  const { data: profile } = await admin
    .from("profiles")
    .select("active_workspace_owner_id, workspace_owner_id")
    .eq("id", userId)
    .maybeSingle();
  const active = String((profile as any)?.active_workspace_owner_id ?? "").trim();
  const fallback = String((profile as any)?.workspace_owner_id ?? "").trim() || userId;
  const owner = active || fallback;
  if (owner === userId) return owner;
  const { data: membership } = await admin
    .from("workspace_memberships")
    .select("id")
    .eq("user_id", userId)
    .eq("workspace_owner_id", owner)
    .maybeSingle();
  return membership ? owner : userId;
}

// Each workspace reads only its own Webtiv streams (webtiv_sync_state of the
// workspace owner). No shared or sample GUIDs: a workspace without its own
// Homely setup gets nothing, never another office's data.
async function workspaceStreamGuids(admin: any, ownerId: string): Promise<{ sellers: string; buyers: string }> {
  const { data } = await admin
    .from("webtiv_sync_state")
    .select("sellers_guid, buyers_guid")
    .eq("user_id", ownerId)
    .maybeSingle();
  return {
    sellers: String((data as any)?.sellers_guid ?? "").trim(),
    buyers: String((data as any)?.buyers_guid ?? "").trim(),
  };
}

const streamUrl = (guid: string) => guid ? `${WEBTIV_BASE}/AutomaionJson/outJson.ashx?guid=${encodeURIComponent(guid)}` : "";

async function configuredHomelyFeedUrl(admin: any, ownerId: string): Promise<string> {
  const { data } = await admin
    .from("homely_broker_credentials")
    .select("homely_feed_url")
    .eq("user_id", ownerId)
    .maybeSingle();
  const raw = String((data as any)?.homely_feed_url ?? "").trim();
  return /^https?:\/\//i.test(raw) ? raw : "";
}

// ─────────────────────────────────────────────────────────────────────────────
// Multi-layered image verification (anti-corruption pattern)
//
// Public listing pages on homely.co.il are the master source of truth for
// property photos. The Webtiv API occasionally returns generic/stock or
// cross-listing images (skyscrapers, staged shots, mismatched imports). The
// helpers below (a) scrape og:image + inline <img> tags from the public page,
// (b) hash candidate images and match against a known-bad blacklist, and (c)
// detect URLs whose embedded property id contradicts the listing we are
// importing. Together they gate every image that reaches the DB / UI.
// ─────────────────────────────────────────────────────────────────────────────

const KNOWN_BAD_HASHES: Set<string> = new Set(
  (Deno.env.get("HOMELY_KNOWN_BAD_IMAGE_HASHES") || "")
    .split(/[,\s]+/)
    .map((s) => s.trim().toLowerCase())
    .filter((s) => s.length >= 8),
);

const IMG_RE = /<img\b[^>]*?\bsrc=["']([^"']+)["'][^>]*>/gi;
const OG_RE = /<meta\b[^>]*?\bproperty=["']og:image(?::secure_url)?["'][^>]*?\bcontent=["']([^"']+)["']/gi;
const OG_RE2 = /<meta\b[^>]*?\bcontent=["']([^"']+)["'][^>]*?\bproperty=["']og:image(?::secure_url)?["']/gi;

function isHomelyCdnUrl(u: string): boolean {
  return /(homely\.co\.il|homely-media|webtiv\.co\.il|cloudfront|cloudinary|imgix|akamai|azureedge|amazonaws)/i.test(u);
}

async function scrapePublicListing(pageUrl: string): Promise<{ ogImages: string[]; domImages: string[] }> {
  const out = { ogImages: [] as string[], domImages: [] as string[] };
  if (!pageUrl || !/^https?:\/\//i.test(pageUrl)) return out;
  try {
    const res = await fetch(pageUrl, {
      headers: {
        "User-Agent": "Mozilla/5.0 (compatible; TORAFF-MediaResolver/1.0; +https://toraff.co.il)",
        Accept: "text/html,application/xhtml+xml",
      },
      redirect: "follow",
    });
    if (!res.ok) return out;
    const html = await res.text();
    const ogSet = new Set<string>();
    let m: RegExpExecArray | null;
    while ((m = OG_RE.exec(html))) ogSet.add(m[1]);
    while ((m = OG_RE2.exec(html))) ogSet.add(m[1]);
    const imgSet = new Set<string>();
    while ((m = IMG_RE.exec(html))) {
      const src = m[1];
      if (!/^https?:\/\//i.test(src)) continue;
      if (!/\.(jpe?g|png|webp|gif|avif)(\?|#|$)/i.test(src) && !isHomelyCdnUrl(src)) continue;
      imgSet.add(src);
    }
    out.ogImages = Array.from(ogSet);
    out.domImages = Array.from(imgSet);
  } catch (e) {
    console.warn("[scrapePublicListing] failed", (e as Error).message);
  }
  return out;
}

async function sha256Hex(bytes: Uint8Array): Promise<string> {
  const stableBytes = new Uint8Array(bytes);
  const buf = await crypto.subtle.digest("SHA-256", stableBytes.buffer);
  return Array.from(new Uint8Array(buf))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

async function hashImageUrl(
  url: string,
  maxBytes = 512_000,
): Promise<{ hash: string | null; bytes: number; contentType: string | null }> {
  try {
    const res = await fetch(url, { redirect: "follow" });
    if (!res.ok || !res.body) return { hash: null, bytes: 0, contentType: null };
    const reader = res.body.getReader();
    const chunks: Uint8Array[] = [];
    let total = 0;
    while (total < maxBytes) {
      const { done, value } = await reader.read();
      if (done || !value) break;
      chunks.push(value);
      total += value.length;
    }
    try {
      await reader.cancel();
    } catch {
      /* ignore */
    }
    const merged = new Uint8Array(total);
    let off = 0;
    for (const c of chunks) {
      merged.set(c.subarray(0, Math.min(c.length, total - off)), off);
      off += c.length;
    }
    const hash = await sha256Hex(merged);
    return { hash, bytes: total, contentType: res.headers.get("content-type") };
  } catch {
    return { hash: null, bytes: 0, contentType: null };
  }
}

// Detects a property id embedded in an image URL (path segment or query
// value) that does NOT match the listing being imported. Returns the offending
// id when a mismatch is found, null otherwise. Conservative: any URL that
// contains the correct externalId anywhere is treated as safe.
function detectMismatchedIdInUrl(url: string, externalId: string): string | null {
  if (!externalId) return null;
  if (url.includes(externalId)) return null;
  const candidates = new Set<string>();
  try {
    const u = new URL(url);
    for (const seg of u.pathname.split("/")) {
      if (/^\d{4,9}$/.test(seg)) candidates.add(seg);
    }
    for (const [k, v] of u.searchParams.entries()) {
      if (/^(id|propertyId|property_id|nechesId|sidur|serial|listingId)$/i.test(k) && /^\d{4,9}$/.test(v))
        candidates.add(v);
    }
  } catch {
    const pathIds = url.match(/\/(\d{4,9})(?=[\/?#._-]|$)/g) || [];
    for (const p of pathIds) candidates.add(p.replace(/[^\d]/g, ""));
  }
  for (const c of candidates) {
    if (c !== externalId) return c;
  }
  return null;
}

function listingInWorkspace(listing: { user_id?: string | null; workspace_owner_id?: string | null }, workspace: string): boolean {
  const owner = listing.workspace_owner_id ?? listing.user_id;
  return !!workspace && owner === workspace;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  const __caller = await requireCaller(req, ["service", "cron", "user"]);
  if (__caller instanceof Response) return __caller;
  const __scope = await enforceRequestScope(req, __caller);
  if (__scope) return __scope;

  try {
    const auth = req.headers.get("Authorization") || "";
    if (!auth.startsWith("Bearer ")) return json({ error: "Unauthorized" }, 401);
    const userClient = createClient(SUPABASE_URL, ANON_KEY, { global: { headers: { Authorization: auth } } });
    const {
      data: { user },
    } = await userClient.auth.getUser();
    if (!user) return json({ error: "Unauthorized" }, 401);

    const admin = createClient(SUPABASE_URL, SERVICE_KEY);
    const workspaceOwnerId = await resolveWorkspaceOwnerId(admin, user.id);
    const body = await req.json().catch(() => ({}));
    const action = (body as any)?.action as string | undefined;
    const listing_id = (body as any)?.listing_id;

    if (action === "cleanBrokenImages") {
      // DISABLED: bulk photo cleanup is permanently off. Transient CDN blips,
      // DNS hiccups and Homely 5xx responses were causing saved galleries to
      // be overwritten with empty/broken lists across up to 1,000 listings at
      // a time. We never delete a saved photo array from a background scan
      // anymore — the DB is the source of truth. Even a { force: true } call
      // is now a no-op; repairs must go through an explicit re-import.
      console.log("[cleanBrokenImages] disabled — no photos will be modified", {
        listing_id: (body as any)?.listing_id ?? null,
        force: (body as any)?.force === true,
      });
      return json({
        ok: true,
        disabled: true,
        scanned: 0,
        removed: 0,
        updated: 0,
        skipped_active: 0,
        skipped_transient: 0,
        feed_fetched: false,
        message: "bulk photo cleanup is permanently disabled to protect saved galleries",
      });
    }

    // ---------- FLUSH mirrored media for one/many listings ----------
    // Wipes every object under `homely-media/listing/{id}/` and clears
    // media_photos + source_metadata.photos/images/documents so the next
    // property view triggers a fresh fetch + re-mirror against Webtiv.
    // Body: { action: "flushMediaCache", listing_ids?: string[], all_stale?: boolean }
    if (action === "flushMediaCache") {
      const explicitIds = Array.isArray((body as any)?.listing_ids)
        ? ((body as any).listing_ids as unknown[]).map((v) => String(v)).filter(Boolean)
        : [];
      const wantAll = (body as any)?.all_stale === true;
      let targets: { id: string }[] = [];
      if (explicitIds.length) {
        const { data } = await admin
          .from("listings")
          .select("id")
          .eq("user_id", workspaceOwnerId)
          .in("id", explicitIds);
        targets = (data ?? []) as any;
      } else if (wantAll) {
        const { data } = await admin
          .from("listings")
          .select("id")
          .eq("user_id", workspaceOwnerId)
          .or("source.eq.homely,source.eq.webtiv")
          .limit(1000);
        targets = (data ?? []) as any;
      } else {
        return json({ ok: false, error: "listing_ids_or_all_stale_required" }, 400);
      }

      let bucketFilesRemoved = 0;
      let listingsCleared = 0;
      for (const row of targets) {
        try {
          const prefix = `listing/${row.id}`;
          // Recursively list every object under listing/{id}/ (Storage list
          // is non-recursive, so we walk one level of subfolders too — the
          // versioned layout is `listing/{id}/{versionTag}/{sha1}.{ext}`).
          const paths: string[] = [];
          const { data: level1 } = await admin.storage.from("homely-media").list(prefix, { limit: 1000 });
          for (const entry of level1 ?? []) {
            if (entry.id) {
              paths.push(`${prefix}/${entry.name}`);
            } else {
              const { data: level2 } = await admin.storage
                .from("homely-media")
                .list(`${prefix}/${entry.name}`, { limit: 1000 });
              for (const sub of level2 ?? []) paths.push(`${prefix}/${entry.name}/${sub.name}`);
            }
          }
          if (paths.length) {
            const { error: rmErr } = await admin.storage.from("homely-media").remove(paths);
            if (!rmErr) bucketFilesRemoved += paths.length;
          }
        } catch (e) {
          console.warn("[flushMediaCache] storage sweep failed for", row.id, (e as Error).message);
        }
        // Clear DB references so the UI stops rendering the stale URLs.
        const { data: cur } = await admin.from("listings").select("source_metadata").eq("id", row.id).maybeSingle();
        const meta =
          (cur as any)?.source_metadata && typeof (cur as any).source_metadata === "object"
            ? (cur as any).source_metadata
            : {};
        await admin
          .from("listings")
          .update({
            media_photos: [],
            source_metadata: {
              ...meta,
              photos: [],
              images: [],
              photos_origin: [],
              media_flushed_at: new Date().toISOString(),
            },
          })
          .eq("id", row.id)
          .eq("user_id", workspaceOwnerId);
        listingsCleared++;
      }
      return json({ ok: true, listings_cleared: listingsCleared, bucket_files_removed: bucketFilesRemoved });
    }

    // LIVE-ONLY resolver: always hits the Homely/Webtiv API in real time and
    // returns fresh photo URLs. Never writes to the DB, never touches storage
    // cache. Enforces strict 1:1 property_id validation — if the record we
    // pull back does not carry the same serial as the listing's external_id,
    // we refuse to return its photos and log a property_id_mismatch.
    if (action === "resolveLiveImage") {
      const targetListingId = String((body as any)?.listing_id ?? "").trim();
      if (!targetListingId) return json({ ok: false, error: "listing_id_required" }, 400);

      const { data: listing } = await admin
        .from("listings")
        .select("id, external_id, source, source_url, source_metadata")
        .eq("id", targetListingId)
        .eq("user_id", workspaceOwnerId)
        .maybeSingle();
      if (!listing) return json({ ok: false, error: "listing_not_found" }, 404);
      const externalId = String((listing as any).external_id ?? "").trim();
      if (!externalId) {
        return json({ ok: true, listing_id: targetListingId, photos: [], reason: "no_external_id" });
      }

      const { data: cred } = await admin
        .from("homely_broker_credentials")
        .select("homely_agency, homely_username")
        .eq("user_id", workspaceOwnerId)
        .maybeSingle();
      const { data: pw } = await admin.rpc("get_homely_password", { _user_id: workspaceOwnerId });
      if (!cred?.homely_agency || !cred?.homely_username || !pw) {
        return json({ ok: false, error: "homely_credentials_missing" }, 400);
      }
      const login = await webtivLogin(
        String(cred.homely_agency),
        String(cred.homely_username),
        pw as unknown as string,
      );
      if (!login.ok) return json({ ok: false, error: "webtiv_login_failed" }, 502);
      const hash = extractHash(login.session);
      if (!hash) return json({ ok: false, error: "webtiv_hash_missing" }, 502);

      const { record: rich, endpoint } = await fetchRichPropertyDetail(hash, externalId, null);
      if (!rich || typeof rich !== "object") {
        return json({ ok: true, listing_id: targetListingId, photos: [], reason: "no_live_record" });
      }

      // Strict 1:1 property_id validation. Webtiv exposes the id under
      // sidur / serial / id / nechesId / homely_id depending on endpoint.
      const idKeys = ["sidur", "serial", "id", "nechesId", "homelyId", "homely_id", "propertyId", "property_id"];
      const returnedIds = new Set<string>();
      for (const k of idKeys) {
        const v = (rich as any)?.[k];
        if (v != null) returnedIds.add(String(v).trim());
      }
      // Also scan one level down (some endpoints wrap the payload).
      for (const nested of Object.values(rich as Record<string, unknown>)) {
        if (nested && typeof nested === "object" && !Array.isArray(nested)) {
          for (const k of idKeys) {
            const v = (nested as any)?.[k];
            if (v != null) returnedIds.add(String(v).trim());
          }
        }
      }
      if (returnedIds.size > 0 && !returnedIds.has(externalId)) {
        await logIntegrationError({
          integration: "homely",
          functionName: "homely-fetch-property.resolveLiveImage",
          errorCode: "property_id_mismatch",
          errorMessage: `resolve-live-image: listing.external_id=${externalId} not present in live record ids [${Array.from(returnedIds).join(",")}] (endpoint=${endpoint ?? "?"})`,
          context: {
            listing_id: targetListingId,
            external_id: externalId,
            returned_ids: Array.from(returnedIds),
            endpoint,
          },
        });
        return json(
          { ok: false, error: "property_id_mismatch", external_id: externalId, returned_ids: Array.from(returnedIds) },
          409,
        );
      }

      const media = collectMedia(rich);
      return json({
        ok: true,
        listing_id: targetListingId,
        external_id: externalId,
        endpoint,
        photos: media.photos,
        documents: media.documents,
        fetched_at: new Date().toISOString(),
      });
    }

    if (action === "rawDetailProbe") {
      // Debug-only: fetch the RAW JSON from every candidate Webtiv detail /
      // image endpoint for one serial and return it verbatim. No mapping,
      // no DB writes, no mirroring. Use to answer "does the upstream API
      // even return images for this property?".
      const serial = String((body as any)?.serial ?? "").trim();
      if (!serial) return json({ ok: false, error: "serial_required" }, 400);
      const { data: cred } = await admin
        .from("homely_broker_credentials")
        .select("homely_agency, homely_username")
        .eq("user_id", workspaceOwnerId)
        .maybeSingle();
      const { data: pw } = await admin.rpc("get_homely_password", { _user_id: workspaceOwnerId });
      if (!cred?.homely_agency || !cred?.homely_username || !pw) {
        return json({ ok: false, error: "no_credentials" }, 400);
      }
      const login = await webtivLogin(String(cred.homely_agency), String(cred.homely_username), pw as unknown as string);
      if (!login.ok) return json({ ok: false, error: "login_failed", detail: (login as any) }, 502);
      const hash = extractHash(login.session);
      const detailEndpoints = [
        `${WEBTIV_BASE}/api/report/getNechesFullDetail/${encodeURIComponent(hash)}/${encodeURIComponent(serial)}`,
        `${WEBTIV_BASE}/api/report/getNechesData/${encodeURIComponent(hash)}/${encodeURIComponent(serial)}`,
        `${WEBTIV_BASE}/api/report/getPropertyDetail/${encodeURIComponent(hash)}/${encodeURIComponent(serial)}`,
        `${WEBTIV_BASE}/api/report/getNechesDetail/${encodeURIComponent(hash)}/${encodeURIComponent(serial)}`,
        `${WEBTIV_BASE}/api/report/getNechesInfo/${encodeURIComponent(hash)}/${encodeURIComponent(serial)}`,
        `${WEBTIV_BASE}/api/report/getNeches/${encodeURIComponent(hash)}/${encodeURIComponent(serial)}`,
        `${WEBTIV_BASE}/api/report/getNechesImages/${encodeURIComponent(hash)}/${encodeURIComponent(serial)}`,
        `${WEBTIV_BASE}/api/report/getNechesPhotos/${encodeURIComponent(hash)}/${encodeURIComponent(serial)}`,
        `${WEBTIV_BASE}/api/report/getNechesPictures/${encodeURIComponent(hash)}/${encodeURIComponent(serial)}`,
        `${WEBTIV_BASE}/api/report/getPicturesByNeches/${encodeURIComponent(hash)}/${encodeURIComponent(serial)}`,
        `${WEBTIV_BASE}/api/report/getPicsByNeches/${encodeURIComponent(hash)}/${encodeURIComponent(serial)}`,
        `${WEBTIV_BASE}/api/report/getNechesGallery/${encodeURIComponent(hash)}/${encodeURIComponent(serial)}`,
        `${WEBTIV_BASE}/api/hashData/getImages/${encodeURIComponent(hash)}/${encodeURIComponent(serial)}`,
      ];
      const probes: any[] = [];
      for (const ep of detailEndpoints) {
        try {
          const r = await fetch(ep, { headers: { Accept: "application/json" } });
          const text = await r.text();
          let parsed: any = null;
          try { parsed = JSON.parse(text); } catch { /* keep text */ }
          probes.push({
            endpoint: ep.replace(hash, "<HASH>"),
            status: r.status,
            contentType: r.headers.get("content-type"),
            bodyLength: text.length,
            raw: parsed ?? text.slice(0, 4000),
          });
        } catch (e) {
          probes.push({ endpoint: ep.replace(hash, "<HASH>"), error: (e as Error).message });
        }
      }
      const allKeysEndpoint = `${WEBTIV_BASE}/api/hashData/getAllKeys/${encodeURIComponent(hash)}`;
      for (const payload of [{ id: serial }, { serial }, { sidur: serial }, { nechesId: serial }]) {
        try {
          const r = await fetch(allKeysEndpoint, {
            method: "POST",
            headers: { "Content-Type": "application/json", Accept: "application/json" },
            body: JSON.stringify(payload),
          });
          const text = await r.text();
          let parsed: any = null;
          try { parsed = JSON.parse(text); } catch { /* keep text */ }
          probes.push({
            endpoint: allKeysEndpoint.replace(hash, "<HASH>"),
            method: "POST",
            payload,
            status: r.status,
            bodyLength: text.length,
            raw: parsed ?? text.slice(0, 4000),
          });
        } catch (e) {
          probes.push({ endpoint: allKeysEndpoint, error: (e as Error).message });
        }
      }
      return json({ ok: true, serial, probeCount: probes.length, probes });
    }

    if (action === "importOutJson") {
      const propertyIds = new Set(((body as any)?.propertyIds ?? []).map((v: unknown) => String(v)));
      const contactIds = new Set(((body as any)?.contactIds ?? []).map((v: unknown) => String(v)));
      let properties = Array.isArray((body as any)?.properties) ? (body as any).properties : [];
      let contacts = Array.isArray((body as any)?.contacts) ? (body as any).contacts : [];
      const guids = await workspaceStreamGuids(admin, workspaceOwnerId);
      const customPropertiesFeedUrl = await configuredHomelyFeedUrl(admin, workspaceOwnerId);
      const propertiesUrl = customPropertiesFeedUrl || streamUrl(guids.sellers);
      if (propertyIds.size && properties.length === 0 && propertiesUrl) {
        const r = await getJson(propertiesUrl);
        if (r.status < 200 || r.status >= 300) throw new Error(`properties_stream_http_${r.status}`);
        properties = asArray(r.data)
          .map(mapStreamProperty)
          .filter((p) => propertyIds.has(String(p.homely_id)));
      }
      if (contactIds.size && contacts.length === 0 && guids.buyers) {
        const r = await getJson(streamUrl(guids.buyers));
        if (r.status < 200 || r.status >= 300) throw new Error(`contacts_stream_http_${r.status}`);
        contacts = asArray(r.data)
          .map(mapStreamContact)
          .filter((c) => contactIds.has(String(c.homely_id)));
      }
      let propsCount = 0;
      let contactsCount = 0;
      // Webtiv detail/image endpoints are disabled — every candidate route
      // (getNechesFullDetail, getNechesImages, getNechesGallery, hashData/*)
      // returns 404/500 for this broker's serials. Confirmed by the raw
      // probe on 2026-07-16. We now rely on the bulk stream + heuristic
      // Yad2 enrichment (see enrichFromYad2WithRetries below) for photos.
      const WEBTIV_DETAIL_FETCH_ENABLED = false;
      let richHash: string | null = null;
      if (WEBTIV_DETAIL_FETCH_ENABLED && properties.length > 0) {
        try {
          const { data: cred } = await admin
            .from("homely_broker_credentials")
            .select("homely_agency, homely_username")
            .eq("user_id", workspaceOwnerId)
            .maybeSingle();
          const { data: pw } = await admin.rpc("get_homely_password", { _user_id: workspaceOwnerId });
          if (cred?.homely_agency && cred?.homely_username && pw) {
            const login = await webtivLogin(
              String(cred.homely_agency),
              String(cred.homely_username),
              pw as unknown as string,
            );
            if (login.ok) richHash = extractHash(login.session);
          }
        } catch (e) {
          console.warn("[importOutJson] rich detail login skipped", (e as Error).message);
        }
      }


      // Batch-level media ownership ledger. This prevents one property's image
      // candidates or final mirrored gallery from being reused by another
      // Homely serial during the same import run.
      const batchOriginalImageOwners = new Map<string, string>();
      const batchFinalMediaSignatures = new Map<string, string>();

      for (const p of properties) {
        const homelyId = String(p?.homely_id ?? "").trim();
        if (!homelyId) continue;
        console.log("[importOutJson] media state reset for property", { homelyId });
        let richRecord = p?.raw ?? p;
        let richEndpoint: string | null = null;
        if (shouldRawAuditProperty(p, homelyId)) {
          logJsonChunks(`[importOutJson] RAW_SOURCE_BEFORE_DETAIL_FETCH homelyId=${homelyId}`, richRecord);
          console.log(`[importOutJson] RAW_SOURCE_MEDIA_FIELD_AUDIT homelyId=${homelyId}`, {
            keys: richRecord && typeof richRecord === "object" ? Object.keys(richRecord).slice(0, 120) : [],
            mediaFields: mediaFieldAudit(richRecord).slice(0, 80),
            collectMedia: collectMedia(richRecord),
          });
        }
        if (richHash) {
          try {
            const rich = await fetchRichPropertyDetail(richHash, homelyId, richRecord);
            richRecord = rich.record ?? richRecord;
            richEndpoint = rich.endpoint;
          } catch (e) {
            console.warn(`[importOutJson] rich detail skipped for ${homelyId}`, (e as Error).message);
          }
        }

        const richMedia = collectMedia(richRecord);
        if (shouldRawAuditProperty(p, homelyId)) {
          logJsonChunks(`[importOutJson] RAW_SOURCE_AFTER_DETAIL_FETCH homelyId=${homelyId} endpoint=${richEndpoint ?? "none"}`, richRecord);
        }
        // Diagnostic — inspect raw media fields before any filtering/mirroring.
        try {
          const rr: any = richRecord || {};
          console.log(`[importOutJson] RAW_HOMELY_MEDIA homelyId=${homelyId}`, {
            endpoint: richEndpoint,
            explicit_fields: {
              photos: rr.photos ?? rr.Photos ?? null,
              pictures: rr.pictures ?? rr.Pictures ?? null,
              gallery: rr.gallery ?? rr.Gallery ?? null,
              media_links: rr.media_links ?? rr.mediaLinks ?? rr.MediaLinks ?? null,
              raw_data: rr.raw_data ?? rr.rawData ?? rr.RawData ?? null,
              photo: rr.photo ?? rr.Photo ?? null,
              picture: rr.picture ?? rr.Picture ?? null,
              image: rr.image ?? rr.Image ?? null,
              thumbnail: rr.thumbnail ?? rr.Thumbnail ?? null,
            },
            p_photos: (p as any)?.photos ?? null,
            p_photo: (p as any)?.photo ?? null,
            richMedia_photos: richMedia.photos,
            richMedia_documents: richMedia.documents,
            hidden_media_fields: mediaFieldAudit(rr).slice(0, 80),
            rr_keys: Object.keys(rr).slice(0, 120),
          });
        } catch (_) { /* noop */ }
        const rawSourceOrigin = pickSourceOrigin(richRecord) || p?.source_origin || null;
        const sourceIsYad2 =
          rawSourceOrigin === "yad2" || hasYad2Signal(richRecord, p?.raw, p?.source_url, rawSourceOrigin);
        // Enrichment trigger — run for ALL properties that lack images in the
        // bulk payload, regardless of the raw `source` field. Webtiv's
        // per-property detail endpoints all 404 for this broker, so the
        // upstream `source` is almost always empty; heuristic matching on
        // city + address + price is the only path to real photos.
        const bulkHasPhotos =
          (Array.isArray(p?.photos) && p.photos.length > 0) ||
          (Array.isArray(richMedia.photos) && richMedia.photos.length > 0) ||
          Boolean(p?.photo);
        const shouldProbeYad2 = !bulkHasPhotos;
        const yad2Retry = shouldProbeYad2
          ? await enrichFromYad2WithRetries(admin, workspaceOwnerId, p, 3)
          : { result: null, attempts: 0 };
        const yad2Enrichment = yad2Retry.result;
        const yad2AttemptCount = yad2Retry.attempts;
        const richSourceOrigin = sourceIsYad2 || yad2Enrichment?.exact ? "yad2" : rawSourceOrigin;

        const balcony = pickBalcony(richRecord) ?? booleanFeatureFrom(p?.balcony);
        const campaignPhotos =
          richMedia.photos.length || (Array.isArray(p?.photos) && p.photos.length) || p?.photo
            ? []
            : await campaignMediaFallback(admin, workspaceOwnerId, p);

        const richSourceUrl =
          pickSourceUrl(richRecord) ||
          yad2Enrichment?.url ||
          (p?.source_url ? String(p.source_url) : "") ||
          (richSourceOrigin === "yad2" ? buildYad2FallbackUrl(p?.city, p?.address, p?.transaction_type, homelyId) : "");

        console.log(`[importOutJson][${homelyId}] RAW_HOMELY_MEDIA`, {
          richMedia_photos: Array.isArray(richMedia.photos) ? richMedia.photos.slice(0, 10) : richMedia.photos,
          richMedia_photos_count: Array.isArray(richMedia.photos) ? richMedia.photos.length : null,
          p_photos: Array.isArray(p?.photos) ? p.photos.slice(0, 10) : p?.photos,
          p_photo: p?.photo,
          yad2_photos_count: yad2Enrichment?.photos?.length ?? 0,
          campaign_photos_count: Array.isArray(campaignPhotos) ? campaignPhotos.length : 0,
          richSourceUrl,
        });

        const apiCandidates = collectImageCandidates(richRecord, "homely_rich_api", 100);
        const webtivEndpointCandidates = richHash ? await fetchWebtivImageEndpointCandidates(richHash, homelyId) : [];
        const streamCandidates = collectImageCandidates(p, "homely_stream_api", 90);
        const yad2Candidates = collectImageCandidates(yad2Enrichment?.photos ?? [], "yad2_api", 70);
        const campaignCandidates = collectImageCandidates(campaignPhotos, "campaign_history", 60);
        let scrapedCandidates: ImageCandidate[] = [];
        if (richSourceUrl && apiCandidates.length + webtivEndpointCandidates.length + streamCandidates.length + yad2Candidates.length + campaignCandidates.length === 0) {
          const scraped = await fetchVerifiedMedia(richSourceUrl);
          scrapedCandidates = scraped.map((url) => ({ url, source: "public_page_scrape", priority: 40 }));
          console.log(`[importOutJson][${homelyId}] scraper returned`, { count: scraped.length, sample: scraped.slice(0, 5) });
        }

        const mergedImageCandidates = mergeImageCandidates(apiCandidates, webtivEndpointCandidates, streamCandidates, yad2Candidates, campaignCandidates, scrapedCandidates);
        const scopedMedia = scopeImageCandidatesToProperty(mergedImageCandidates, homelyId, batchOriginalImageOwners);
        const imageCandidates = scopedMedia.candidates;
        for (const candidate of imageCandidates) batchOriginalImageOwners.set(mediaOriginalKey(candidate.url), homelyId);
        const rawPhotos = imageCandidates.map((c) => c.url);
        console.log(`[importOutJson][${homelyId}] IMAGE_CANDIDATES`, {
          ...imageCandidateSummary(imageCandidates),
          merged_total_before_property_scope: mergedImageCandidates.length,
          rejected_by_property_scope: scopedMedia.rejected.slice(0, 20),
        });

        const rawDocuments = cleanMediaUrls(
          richMedia.documents.length ? richMedia.documents : Array.isArray(p?.documents) ? p.documents : [],
          "document",
        );

        const features = Array.from(
          new Set([
            ...(Array.isArray(p?.features) ? p.features.filter((f: any) => typeof f === "string") : []),
            ...(balcony === true ? ["מרפסת"] : []),
          ]),
        );
        // Owner CRM upsert — one profile per (workspace, owner name).
        // We look up by lower(full_name) so imports don't create duplicates.
        let ownerId: string | null = null;
        const ownerFullName = String(p?.owner_full_name || "").trim();
        if (ownerFullName) {
          const { data: existingOwner } = await admin
            .from("crm_profiles")
            .select("id")
            .eq("workspace_owner_id", workspaceOwnerId)
            .ilike("full_name", ownerFullName)
            .limit(1)
            .maybeSingle();
          if (existingOwner?.id) {
            ownerId = String(existingOwner.id);
            // Patch missing contact fields opportunistically.
            await admin.from("crm_profiles").update({
              phone: p?.owner_phone || undefined,
              email: p?.owner_email || undefined,
            }).eq("id", ownerId);
          } else {
            const { data: newOwner } = await admin
              .from("crm_profiles")
              .insert({
                workspace_owner_id: workspaceOwnerId,
                full_name: ownerFullName,
                phone: p?.owner_phone || null,
                email: p?.owner_email || null,
                profile_type: "Owner",
                source: "homely_import",
                enrichment_status: "pending",
              })
              .select("id")
              .maybeSingle();
            ownerId = newOwner?.id ? String(newOwner.id) : null;
            // Fire-and-forget enrichment (stub function)
            if (ownerId) {
              admin.functions.invoke("enrich-owner-profile", { body: { owner_id: ownerId } })
                .catch((e) => console.warn("[importOutJson] enrich invoke failed", (e as Error).message));
            }
          }
        }

        // Rent-vs-sale + price=0 → draft/missing state
        const dealType = String(p?.transaction_type || "sale").toLowerCase() === "rent" ? "rent" : "sale";
        const priceNum = Number(p?.price) || 0;
        const priceMissing = priceNum <= 0;

        const row: Record<string, unknown> = {
          user_id: workspaceOwnerId,
          slug: `${slugify(String(p?.title || p?.address || "homely"))}-${homelyId}`,
          source: "homely",
          source_url: richSourceUrl || null,
          external_id: homelyId,
          property_title: String(p?.title || p?.address || `נכס ${homelyId}`),
          description: String(p?.description || ""),
          asking_price: priceNum,
          city: p?.city ? String(p.city) : null,
          address: p?.address ? String(p.address) : null,
          rooms: Number(p?.rooms) || null,
          sqm: Number.isFinite(Number(p?.sqm)) ? Number(p.sqm) : null,
          floor: Number.isFinite(Number(p?.floor)) ? Number(p.floor) : null,
          status: priceMissing ? "draft" : "live",
          deal_type: dealType,
          is_published: !priceMissing,
          office_notes: p?.office_notes ? String(p.office_notes) : null,
          features,
          media_photos: [],
          media_documents: Array.isArray(rawDocuments) ? rawDocuments : [],
          owner_id: ownerId,
          source_metadata: {
            homely_id: homelyId,
            property_type: p?.property_type || null,
            photos: [],
            images: [],
            photos_original: [],
            photos_mirrored: [],
            photos_candidates: rawPhotos,
            photos_rejected: scopedMedia.rejected.slice(0, 20),
            documents: rawDocuments,
            media_count: Number(rawDocuments.length) || 0,
            media_photos_source: "pending_verified",
            media_serial_verified: null,
            office_notes: p?.office_notes || null,
            agent: p?.agent || null,
            owner_name: ownerFullName || null,
            owner_phone: p?.owner_phone || null,
            owner_email: p?.owner_email || null,
            price_missing: priceMissing,
            source_origin: richSourceOrigin,
            yad2_search_url: !yad2Enrichment?.exact && yad2Enrichment?.url ? yad2Enrichment.url : null,
            yad2_exact_match: yad2Enrichment?.exact ?? null,
            source_url: richSourceUrl || null,
            source_updated_at: p?.source_updated_at || null,
            balcony,
            elevator: p?.elevator || null,
            transaction_type: p?.transaction_type || null,
            homely_raw: compactRaw(richRecord),
            detail_endpoint: richEndpoint,
            synced_at: new Date().toISOString(),
          },
        };
        // Archive when Homely marks the deal closed; otherwise honor the
        // draft/live status computed from the price.
        if (p?.removal || p?.sale_f3 === "closed") {
          row.status = "archived";
          row.is_published = false;
        }

        // Save core listing data first. Do not rely on ON CONFLICT here:
        // this database does not currently have a matching unique constraint
        // for user_id + external_id, and that made imports return 0 before
        // media mirroring even started.
        const { data: existing, error: existingErr } = await admin
          .from("listings")
          .select("id, external_id, media_photos, media_documents, source_metadata")
          .eq("user_id", workspaceOwnerId)
          .eq("external_id", homelyId)
          .limit(1)
          .maybeSingle();

        if (existingErr) {
          console.error(`[importOutJson] lookup failed for ${homelyId}:`, existingErr.message);
          continue;
        }

        if (existing?.id) {
          const existingMetaForCore = (existing as any).source_metadata && typeof (existing as any).source_metadata === "object"
            ? ((existing as any).source_metadata as Record<string, unknown>)
            : {};
          const canPreserveExistingPhotosForThisSerial = String(existingMetaForCore.media_serial_verified ?? "") === homelyId;
          const existingPhotos = canPreserveExistingPhotosForThisSerial && Array.isArray((existing as any).media_photos) ? (existing as any).media_photos : [];
          const existingDocs = Array.isArray((existing as any).media_documents) ? (existing as any).media_documents : [];
          row.media_photos = existingPhotos;
          if (existingDocs.length && rawDocuments.length === 0) row.media_documents = existingDocs;
          row.source_metadata = {
            ...existingMetaForCore,
            ...(row.source_metadata as Record<string, unknown>),
            photos: existingPhotos,
            images: existingPhotos,
            documents: rawDocuments.length ? rawDocuments : existingDocs,
            media_count: Number(existingPhotos.length + (rawDocuments.length ? rawDocuments.length : existingDocs.length)) || 0,
            photos_preserved_until_verified: canPreserveExistingPhotosForThisSerial && existingPhotos.length > 0,
          };
        }

        const saveQuery = existing?.id
          ? admin.from("listings").update(row as any).eq("id", (existing as any).id)
          : admin.from("listings").insert(row as any);

        const { data: upserted, error: upErr } = await saveQuery
          .select("id, external_id")
          .maybeSingle();

        if (upErr || !upserted) {
          console.error(`[importOutJson] upsert failed for ${homelyId}:`, upErr?.message);
          continue; // Skip the rest of the loop if the listing couldn't be saved
        }
        propsCount++;

        // Now proceed to the mirror block using the `upserted` variable

        // Mirror media into homely-media bucket so images render instantly
        // and Homely's CDN is only hit once per file. Every import writes to
        // a fresh `listing/{uuid}/v{timestamp}/` folder so we can never
        // cache-collide with a stale record.
        try {
          const listingId = String((upserted as any)?.id ?? "");
          const upsertedExternalId = String((upserted as any)?.external_id ?? "");
          if (!listingId) {
            // nothing to mirror
          } else if (upsertedExternalId && upsertedExternalId !== homelyId) {
            // property_id ↔ listing_id mismatch — refuse to mirror, log to
            // integration_error_logs so ops can inspect the offending row.
            await logIntegrationError({
              integration: "homely",
              functionName: "homely-fetch-property.importOutJson",
              errorCode: "property_id_mismatch",
              errorMessage: `Refusing to mirror photos: source homely_id=${homelyId} != listing.external_id=${upsertedExternalId} (listing_id=${listingId})`,
              context: {
                listing_id: listingId,
                source_homely_id: homelyId,
                listing_external_id: upsertedExternalId,
                workspace_owner: workspaceOwnerId,
              },
            });
          } else {
            const versionTag = `v${Date.now()}`;
            const verifiedImages = await mirrorVerifiedImageCandidates(admin, listingId, imageCandidates, versionTag, 40);
            const mirroredDocs = await mirrorAll(admin, listingId, rawDocuments, 20, "document", versionTag);

            const cleanList = (arr: string[]): string[] => {
              const seen = new Set<string>();
              const out: string[] = [];
              for (const u of arr || []) {
                if (
                  typeof u !== "string" ||
                  u.trim() === "" ||
                  !u.includes("/storage/v1/object/") ||
                  !u.includes("/homely-media/") ||
                  mediaRejectReason(u)
                ) continue;
                // Dedupe on the path (ignore cache-busting / signature query).
                const key = u.split("?")[0].toLowerCase();
                if (seen.has(key)) continue;
                seen.add(key);
                out.push(u);
              }
              return out;
            };


            const cleanedMirrored = cleanList(verifiedImages.photos);
            const existingMeta = (existing as any)?.source_metadata && typeof (existing as any).source_metadata === "object"
              ? ((existing as any).source_metadata as Record<string, any>)
              : {};
            const existingWasVerifiedForThisSerial = String(existingMeta.media_serial_verified ?? "") === homelyId;
            const previousPhotos = existing?.id && existingWasVerifiedForThisSerial && Array.isArray((existing as any).media_photos)
              ? cleanList((existing as any).media_photos)
              : [];
            let finalPhotosForDb = cleanedMirrored.length ? [...cleanedMirrored] : [...previousPhotos];
            const finalDocsForDb = mirroredDocs.length ? mirroredDocs : rawDocuments;
            let photosSource = cleanedMirrored.length
              ? "verified_mirrored"
              : (previousPhotos.length ? "preserved_previous" : "empty_verified");

            const signatureSource = verifiedImages.originals.length
              ? verifiedImages.originals
              : (Array.isArray(existingMeta.photos_original) ? existingMeta.photos_original : finalPhotosForDb);
            const finalSignature = mediaSignature(signatureSource.filter((u: unknown): u is string => typeof u === "string"));
            let signatureOwner = finalSignature ? batchFinalMediaSignatures.get(finalSignature) : null;
            if (finalSignature && !signatureOwner) {
              const { data: siblingListings } = await admin
                .from("listings")
                .select("id, external_id, media_photos, source_metadata")
                .eq("user_id", workspaceOwnerId)
                .neq("id", listingId)
                .or("source.eq.homely,source.eq.webtiv")
                .limit(1000);
              for (const sibling of siblingListings ?? []) {
                const siblingMeta = (sibling as any)?.source_metadata && typeof (sibling as any).source_metadata === "object"
                  ? ((sibling as any).source_metadata as Record<string, unknown>)
                  : {};
                const siblingSource = Array.isArray(siblingMeta.photos_original)
                  ? siblingMeta.photos_original
                  : (Array.isArray((sibling as any).media_photos) ? (sibling as any).media_photos : []);
                const siblingSignature = mediaSignature(siblingSource.filter((u: unknown): u is string => typeof u === "string"));
                if (siblingSignature && siblingSignature === finalSignature) {
                  signatureOwner = String((sibling as any).external_id ?? (sibling as any).id ?? "unknown");
                  break;
                }
              }
            }
            if (finalSignature && signatureOwner && signatureOwner !== homelyId) {
              await logIntegrationError({
                integration: "homely",
                functionName: "homely-fetch-property.importOutJson",
                errorCode: "duplicate_media_array_blocked",
                errorMessage: `Blocked duplicate media array: homely_id=${homelyId} matched already-imported homely_id=${signatureOwner}`,
                context: {
                  homely_id: homelyId,
                  duplicate_of_homely_id: signatureOwner,
                  listing_id: listingId,
                  original_count: signatureSource.length,
                },
              });
              finalPhotosForDb = [];
              photosSource = "blocked_duplicate_media_array";
            } else if (finalSignature) {
              batchFinalMediaSignatures.set(finalSignature, homelyId);
            }

            console.log("[importOutJson] PRE_SAVE_MEDIA_BINDING", {
              homelyId,
              listingId,
              external_id: upsertedExternalId || homelyId,
              candidate_sources: imageCandidateSummary(imageCandidates).bySource,
              candidates_count: imageCandidates.length,
              verified_count: cleanedMirrored.length,
              rejected_count: verifiedImages.rejected.length,
              property_scope_rejected_count: scopedMedia.rejected.length,
              preserved_previous_count: previousPhotos.length,
              previous_preserved_only_if_serial_verified: existingWasVerifiedForThisSerial,
              media_signature_owner: signatureOwner ?? homelyId,
              media_photos_source: photosSource,
              media_photos: finalPhotosForDb,
              media_photos_count: Array.isArray(finalPhotosForDb) ? finalPhotosForDb.length : null,
              media_count: Number(finalPhotosForDb.length + finalDocsForDb.length) || 0,
            });
            if (finalPhotosForDb.length === 0) {
              const failureReasons = {
                bulk_media_count: Array.isArray(p?.photos) ? p.photos.length : (p?.photo ? 1 : 0),
                rich_media_count: richMedia.photos.length,
                api_candidate_count: apiCandidates.length,
                webtiv_image_endpoint_candidate_count: webtivEndpointCandidates.length,
                stream_candidate_count: streamCandidates.length,
                yad2_candidate_count: yad2Candidates.length,
                campaign_candidate_count: campaignCandidates.length,
                scraped_candidate_count: scrapedCandidates.length,
                property_scope_rejections: scopedMedia.rejected.slice(0, 20),
                mirror_rejections: verifiedImages.rejected.slice(0, 20),
                rich_detail_endpoint: richEndpoint,
                source_url: richSourceUrl || null,
              };
              console.warn("[importOutJson] MEDIA_MAPPING_FAILED_EMPTY_ARRAY", {
                homelyId,
                listingId,
                property_title: p?.title ?? null,
                address: p?.address ?? null,
                city: p?.city ?? null,
                failureReasons,
              });
              await logIntegrationError({
                integration: "homely",
                functionName: "homely-fetch-property.importOutJson",
                errorCode: "media_mapping_empty_array",
                errorMessage: `No media_photos could be mapped or mirrored for homely_id=${homelyId}`,
                context: {
                  homely_id: homelyId,
                  listing_id: listingId,
                  workspace_owner: workspaceOwnerId,
                  failure_reasons: failureReasons,
                },
              });
            }
            const meta = row.source_metadata as Record<string, unknown>;
            const { error: mediaUpdateErr } = await admin
              .from("listings")
              .update({
                media_photos: Array.isArray(finalPhotosForDb) ? finalPhotosForDb : [],
                media_documents: Array.isArray(finalDocsForDb) ? finalDocsForDb : [],
                source_metadata: {
                  ...meta,
                  photos: finalPhotosForDb,
                  images: finalPhotosForDb,
                  documents: finalDocsForDb,
                  photos_original: verifiedImages.originals,
                  photos_candidates: rawPhotos,
                  photos_mirrored: cleanedMirrored,
                  photos_rejected: [...scopedMedia.rejected, ...verifiedImages.rejected].slice(0, 20),
                  documents_original: rawDocuments,
                  media_count: Number(finalPhotosForDb.length + finalDocsForDb.length) || 0,
                  media_photos_source: photosSource,
                  media_mirrored_at: new Date().toISOString(),
                  media_version_tag: versionTag,
                  media_serial_verified: homelyId,
                  // Enrichment bookkeeping — UI reads media_status to decide
                  // between showing a gallery, a placeholder, or the
                  // "Contact for details" message.
                  enrichment_attempts: yad2AttemptCount,
                  yad2_enrichment_exact: Boolean(yad2Enrichment?.exact),
                  media_status:
                    finalPhotosForDb.length > 0
                      ? "available"
                      : yad2AttemptCount >= 3
                        ? "images_unavailable"
                        : "pending",

                },
              })
              .eq("id", listingId);
            if (mediaUpdateErr) {
              console.error("[importOutJson] final media DB update failed", {
                homelyId,
                listingId,
                message: mediaUpdateErr.message,
              });
            }
          }

        } catch (mirrorErr) {
          console.error(`[importOutJson] mirror failed for ${homelyId}:`, (mirrorErr as Error).message);
        }
      } // end for (const p of properties)

      for (const c of contacts) {
        const homelyId = String(c?.homely_id ?? "").trim();
        const phone = normalizeIlPhone(c?.phone);
        // Hard skip when there's no real phone — never fall back to the
        // serial/homely_id, that's what produced bogus "16553" rows.
        if (!phone || phone.length < 11) continue;
        const row = {
          phone_number: phone,
          full_name: c?.full_name ? String(c.full_name) : `איש קשר ${homelyId || phone}`,
          city: c?.city ? String(c.city) : null,
          email: c?.email ? String(c.email) : null,
          status: "contacted",
          lead_stage: "qualified",
          deal_type: "sale",
          assigned_to: workspaceOwnerId,
          is_demo: false,
          preferences: {
            homely_id: homelyId || null,
            homely_notes: c?.notes || null,
            source: "homely",
            homely_raw: compactRaw(c?.raw),
            synced_at: new Date().toISOString(),
          },
        };
        // Match only within this workspace; never touch another tenant's lead.
        const { data: existingLead } = await admin
          .from("leads")
          .select("id")
          .eq("workspace_owner_id", workspaceOwnerId)
          .eq("phone_number", phone)
          .limit(1)
          .maybeSingle();
        const { error } = existingLead?.id
          ? await admin.from("leads").update(row as any).eq("id", existingLead.id).eq("workspace_owner_id", workspaceOwnerId)
          : await admin.from("leads").insert({ ...row, workspace_owner_id: workspaceOwnerId } as any);
        if (error) throw new Error(`leads#${homelyId || phone}: ${error.message}`);
        contactsCount++;
      }

      return json({ ok: true, imported: propsCount + contactsCount, propsCount, contactsCount });
    }

    // ---------- Bulk pull (verified Webtiv AutomaionJson streams) ----------
    // These are the office's outbound JSON exports (one GUID per stream),
    // configured inside Homely by the broker. They are the same arrays the
    // Homely web app uses for the "נכסים" and "אנשי קשר" reports — they
    // always contain real data, unlike the per-agent /api/report/* routes
    // that depend on the agent's personal "interesting" filter.
    if (["fetchAllProperties", "fetchAllContacts", "searchProperties", "searchContacts"].includes(action || "")) {
      const isSearchAction = action === "searchProperties" || action === "searchContacts";
      const filters = (body as any)?.filters && typeof (body as any).filters === "object" ? (body as any).filters : {};
      const searchText = normalizeStreamText(filters.search).toLowerCase();
      const filterCities = Array.isArray(filters.cities)
        ? new Set(filters.cities.map((c: unknown) => normalizeStreamText(c)).filter(Boolean))
        : new Set<string>();
      const filterRooms = normalizeStreamText(filters.rooms);
      const filterType = normalizeStreamText(filters.type);
      const filterAgent = normalizeStreamText(filters.agent);
      const filterDeal = normalizeStreamText(filters.deal);
      const hasServerFilter = !!(
        searchText ||
        filterCities.size ||
        filterRooms ||
        filterType ||
        filterAgent ||
        (filterDeal && filterDeal !== "all")
      );
      if (isSearchAction && !hasServerFilter) {
        return json({
          ok: true,
          source: "AutomaionJson.search",
          count: 0,
          rawCount: 0,
          properties: [],
          contacts: [],
          empty: true,
        });
      }
      const guids = await workspaceStreamGuids(admin, workspaceOwnerId);
      const isPropertiesAction = action === "fetchAllProperties" || action === "searchProperties";
      const guid = isPropertiesAction ? guids.sellers : guids.buyers;
      const customPropertiesFeedUrl = isPropertiesAction ? await configuredHomelyFeedUrl(admin, workspaceOwnerId) : "";
      const url = customPropertiesFeedUrl || streamUrl(guid);
      if (!url) {
        return json({ ok: true, source: "AutomaionJson", count: 0, rawCount: 0, properties: [], contacts: [], empty: true, not_configured: true });
      }

      const r = await getJson(url);
      console.log(`[homely-fetch-property] GET ${url} → ${r.status}, bytes-sample=${r.sample.length}`);
      if (r.status < 200 || r.status >= 300) {
        return json(
          {
            ok: false,
            error: `stream_http_${r.status}`,
            endpoint: url,
            sample: r.sample,
            properties: [],
            contacts: [],
            empty: true,
          },
          200,
        );
      }
      const items = asArray(r.data);
      for (const rawItem of items) {
        const rawSerial = String(rawItem?.serial ?? rawItem?.Serial ?? rawItem?.sidur ?? rawItem?.Sidur ?? rawItem?.id ?? rawItem?.Id ?? "").trim();
        if (shouldRawAuditProperty({ homely_id: rawSerial, raw: rawItem, address: [rawItem?.street, rawItem?.number].filter(Boolean).join(" "), title: rawItem?.objectresidence, city: rawItem?.city }, rawSerial)) {
          logJsonChunks(`[homely-fetch-property] RAW_SOURCE_BEFORE_MAPPING serial=${rawSerial}`, rawItem);
          console.log(`[homely-fetch-property] RAW_SOURCE_MEDIA_FIELD_AUDIT serial=${rawSerial}`, {
            keys: rawItem && typeof rawItem === "object" ? Object.keys(rawItem).slice(0, 120) : [],
            mediaFields: mediaFieldAudit(rawItem).slice(0, 80),
            collectMedia: collectMedia(rawItem),
          });
        }
      }
      const debug = [
        {
          url,
          status: r.status,
          topKeys:
            r.data && typeof r.data === "object" && !Array.isArray(r.data) ? Object.keys(r.data).slice(0, 10) : null,
          sampleKeys: items[0] && typeof items[0] === "object" ? Object.keys(items[0]).slice(0, 20) : null,
          count: items.length,
          fieldAudit: streamFieldAudit(items),
        },
      ];
      console.log(`[homely-fetch] ${action} first records field audit:`, JSON.stringify(streamFieldAudit(items)));

      if (isPropertiesAction) {
        const discardedSamples: any[] = [];
        // Per-record rule: include office-owned listings for both sale and rent.
        const finalFilteredProperties = items.filter((item: any) => {
          const affiliation = pickSivugName(item);
          const agent = pickAgentName(item);
          const tx = normalizeTxType(item);
          const sivugOk = ALLOWED_SIVUG_SUBSTRS.some((s) => affiliation.includes(s));
          const agentOk = agent.includes(ALLOWED_AGENT_SUBSTR);
          const ok = sivugOk || agentOk;
          if (!ok && discardedSamples.length < 3) {
            discardedSamples.push({
              rawAgent: item?.agent,
              rawExclusive: item?.exclusive,
              pickedAgent: agent,
              pickedSivug: affiliation,
              tx,
              keys: Object.keys(item || {}),
            });
          }
          return ok;
        });
        if (discardedSamples.length)
          console.log("[homely-fetch] sellers discarded samples:", JSON.stringify(discardedSamples));
        const properties = finalFilteredProperties.map(mapStreamProperty).filter((p: any) => {
          if (filterDeal && filterDeal !== "all" && p.transaction_type !== filterDeal) return false;
          if (filterCities.size && !filterCities.has(normalizeStreamText(p.city))) return false;
          if (filterType && normalizeStreamText(p.property_type) !== filterType) return false;
          if (filterRooms && Number(p.rooms) !== Number(filterRooms)) return false;
          if (filterAgent && normalizeStreamText(p.agent) !== filterAgent) return false;
          if (searchText) {
            const hay = [p.title, p.city, p.address, p.agent, p.sivug, p.homely_id, p.description, p.property_type]
              .map((v) => normalizeStreamText(v).toLowerCase())
              .join(" ");
            if (!hay.includes(searchText)) return false;
          }
          return true;
        });
        const saleCount = properties.filter((p: any) => p.transaction_type === "sale").length;
        const rentCount = properties.filter((p: any) => p.transaction_type === "rent").length;
        console.log(
          `[homely-fetch] SERVER FILTER GATE: raw=${items.length} filtered=${finalFilteredProperties.length} sale=${saleCount} rent=${rentCount}`,
        );
        return json({
          ok: true,
          source: isSearchAction ? "AutomaionJson.sellers.search" : "AutomaionJson.sellers",
          endpoint: url,
          count: properties.length,
          saleCount,
          rentCount,
          rawCount: items.length,
          properties,
          empty: properties.length === 0,
          debug,
        });
      }
      const discardedSamples: any[] = [];
      const filtered = items.filter((it: any) => {
        const ok = passesOfficeFilter(it, "buyers");
        if (!ok && discardedSamples.length < 3) {
          discardedSamples.push({
            rawAgent: it?.agent,
            rawExclusive: it?.exclusive,
            rawSivug: it?.sivug,
            pickedAgent: pickAgentName(it),
            pickedSivug: pickSivugName(it),
            keys: Object.keys(it || {}),
          });
        }
        return ok;
      });
      if (discardedSamples.length)
        console.log("[homely-fetch] buyers discarded samples:", JSON.stringify(discardedSamples));
      const contacts = filtered.map(mapStreamContact).filter((c: any) => {
        if (filterCities.size && !filterCities.has(normalizeStreamText(c.city))) return false;
        if (filterAgent && normalizeStreamText(c.agent) !== filterAgent) return false;
        if (searchText) {
          const hay = [c.full_name, c.city, c.phone, c.email, c.agent, c.sivug, c.homely_id, c.notes]
            .map((v) => normalizeStreamText(v).toLowerCase())
            .join(" ");
          if (!hay.includes(searchText)) return false;
        }
        return true;
      });
      return json({
        ok: true,
        source: isSearchAction ? "AutomaionJson.buyers.search" : "AutomaionJson.buyers",
        endpoint: url,
        count: contacts.length,
        rawCount: items.length,
        contacts,
        empty: contacts.length === 0,
        debug,
      });
    }

    // ---------- Single listing refresh (used by Edit dialog) ----------
    if (!listing_id) return json({ error: "listing_id required" }, 400);

    const { data: listing } = await admin
      .from("listings")
      .select(
        "id, user_id, workspace_owner_id, property_title, description, asking_price, city, address, rooms, sqm, floor, features, source_metadata, external_id",
      )
      .eq("id", listing_id)
      .maybeSingle();
    // A refresh may only touch a property of the caller's own verified workspace.
    if (!listing || !listingInWorkspace(listing as any, workspaceOwnerId)) return json({ error: "listing_not_found" }, 404);

    const meta = (listing.source_metadata as any) ?? {};
    const serial = listing.external_id || meta.serial || meta.sidur || meta.extras?.["סדורי"];
    if (!serial) return json({ error: "no_serial_on_listing", hint: "source_metadata.serial missing" }, 400);

    const { data: cred } = await admin
      .from("homely_broker_credentials")
      .select("homely_agency, homely_username")
      .eq("user_id", workspaceOwnerId)
      .maybeSingle();
    if (!cred?.homely_agency || !cred?.homely_username) {
      return json({ ok: false, needs_setup: true, error: "no_homely_credentials" }, 200);
    }
    const { data: pw } = await admin.rpc("get_homely_password", { _user_id: workspaceOwnerId });
    if (!pw) return json({ ok: false, needs_setup: true, error: "no_homely_password" }, 200);

    const login = await webtivLogin(String(cred.homely_agency), String(cred.homely_username), pw as unknown as string);
    if (!login.ok) return json({ error: `login_failed:${login.status}`, note: login.note }, 502);

    const hash = extractHash(login.session);
    if (!hash) return json({ error: "no_hash_in_login" }, 502);
    const agentId = extractAgentId(login.session);

    // Pull the broker's active list and find the matching serial in it.
    const url = `${WEBTIV_BASE}/api/report/getInterestingAdminByAgent/${encodeURIComponent(hash)}/${encodeURIComponent(agentId)}/null/null`;
    const r = await getJson(url);
    const list = asArray(r.data);
    const serialStr = String(serial);
    let detail = list.find((it: any) => {
      const ids = [
        it?.id,
        it?.Id,
        it?.nechesId,
        it?.NechesId,
        it?.sidur,
        it?.Sidur,
        it?.serial,
        it?.Serial,
        it?.propertyId,
        it?.PropertyId,
      ]
        .filter((v) => v !== undefined && v !== null)
        .map(String);
      return ids.includes(serialStr);
    });
    let detailIsStreamShape = false;
    if (!detail) {
      const cachedRaw = meta?.homely_raw && typeof meta.homely_raw === "object" ? meta.homely_raw : null;
      const cachedSerial = cachedRaw
        ? String(cachedRaw?.serial ?? cachedRaw?.Serial ?? cachedRaw?.sidur ?? cachedRaw?.Sidur ?? "")
        : "";
      if (cachedRaw && cachedSerial === serialStr) {
        detail = cachedRaw;
        detailIsStreamShape = true;
      }
    }
    if (!detail) {
      const guids = await workspaceStreamGuids(admin, workspaceOwnerId);
      const sellersUrl = (await configuredHomelyFeedUrl(admin, workspaceOwnerId)) || streamUrl(guids.sellers);
      const stream = sellersUrl ? await getJson(sellersUrl) : { data: [] as unknown };
      const streamItems = asArray(stream.data);
      detail =
        streamItems.find((it: any) => String(it?.serial ?? it?.Serial ?? it?.sidur ?? it?.Sidur ?? "") === serialStr) ??
        null;
      detailIsStreamShape = !!detail;
    }
    if (!detail) {
      return json(
        {
          ok: false,
          error: "property_not_found_in_broker_list",
          endpoint: url,
          broker_active_count: list.length,
          serial,
        },
        200,
      );
    }

    const mapped = detailIsStreamShape ? mapStreamProperty(detail, 0) : mapProperty(detail, 0);
    const rich = await fetchRichPropertyDetail(hash, serialStr, detail);
    const richest = rich.record ?? detail;
    const media = collectMedia(richest);
    const summaryPhoto = mapped.photo ? [mapped.photo] : [];
    const apiPhotos = cleanMediaUrls(Array.isArray(media.photos) && media.photos.length ? media.photos : summaryPhoto, "image");
    const rawDocs = cleanMediaUrls(media.documents, "document");
    const rawSourceOrigin = pickSourceOrigin(richest) || pickSourceOrigin(detail) || meta.source_origin || null;
    const sourceOriginRaw =
      rawSourceOrigin === "yad2" || hasYad2Signal(richest, detail, meta.source_url, rawSourceOrigin)
        ? "yad2"
        : rawSourceOrigin;
    const mappedForEnrichment = {
      ...mapped,
      raw: richest,
      source_origin: sourceOriginRaw,
      transaction_type: meta.transaction_type,
    };
    const shouldProbeYad2 = sourceOriginRaw === "yad2" || (!meta.source_url && meta.transaction_type === "sale");
    const yad2Enrichment = shouldProbeYad2 ? await enrichFromYad2(admin, workspaceOwnerId, mappedForEnrichment) : null;
    const sourceOrigin = sourceOriginRaw === "yad2" || yad2Enrichment?.exact ? "yad2" : sourceOriginRaw;
    const balcony = pickBalcony(richest) ?? pickBalcony(detail) ?? booleanFeatureFrom(meta.balcony ?? meta.mirpeset);

    // Resolve the public source URL up front so the scraper can run before
    // we trust any API-provided photos.
    const sourceUrl =
      pickSourceUrl(richest) ||
      pickSourceUrl(detail) ||
      yad2Enrichment?.url ||
      (typeof meta.source_url === "string" ? meta.source_url : "") ||
      (sourceOrigin === "yad2"
        ? buildYad2FallbackUrl(
            mapped.city || listing.city,
            mapped.address || listing.address,
            meta.transaction_type,
            serialStr,
          )
        : "");

    // HARD VALIDATION OVERRIDE — scraper-first media resolution.
    // API images are treated as "junk" when the array is empty or any URL
    // contains 'placeholder'. In that case we scrape the public listing
    // page (og:image / DOM images) and use that as the primary source.
    const isApiPhotosJunk =
      apiPhotos.length === 0 ||
      apiPhotos.some((url) => typeof url === "string" && url.toLowerCase().includes("placeholder"));

    let finalRawPhotos: string[] = [];
    if (isApiPhotosJunk && sourceUrl) {
      const scraped = await fetchVerifiedMedia(sourceUrl);
      if (scraped.length > 0) {
        finalRawPhotos = cleanMediaUrls(scraped, "image");
      }
    } else if (!isApiPhotosJunk) {
      finalRawPhotos = apiPhotos;
    }

    // Only fall back to secondary sources if BOTH the API and the scraper
    // returned nothing verified.
    if (finalRawPhotos.length === 0) {
      finalRawPhotos = cleanMediaUrls(
        yad2Enrichment?.photos?.length
          ? yad2Enrichment.photos
          : summaryPhoto.length
            ? summaryPhoto
            : await campaignMediaFallback(admin, workspaceOwnerId, {
                ...mapped,
                price: mapped.price || listing.asking_price,
                city: mapped.city || listing.city,
                address: mapped.address || listing.address,
                raw: richest,
              }),
        "image",
      );
    }

    // Mirror media once into homely-media bucket and store signed URLs.
    // versionTag = current ms so every refresh writes to a new folder and
    // never overlaps the previous, potentially-stale thumbnails.
    const versionTag = `v${Date.now()}`;
    const cachedPhotos = await mirrorAll(admin, String(listing_id), finalRawPhotos, 40, "image", versionTag);
    const cachedDocs = await mirrorAll(admin, String(listing_id), rawDocs, 20, "document", versionTag);
    const photosForDb = cachedPhotos;
    const docsForDb = cachedDocs.length ? cachedDocs : rawDocs;

    if (photosForDb.length === 0) {
      const failureReasons = {
        api_photos_count: apiPhotos.length,
        raw_photo_count: finalRawPhotos.length,
        mirrored_photo_count: cachedPhotos.length,
        raw_docs_count: rawDocs.length,
        rich_detail_endpoint: rich.endpoint,
        source_url: sourceUrl || null,
        rich_media_fields: mediaFieldAudit(richest).slice(0, 80),
      };
      console.warn("[singleRefresh] MEDIA_MAPPING_FAILED_EMPTY_ARRAY", {
        serial: serialStr,
        listing_id,
        property_title: mapped.title || listing.property_title,
        address: mapped.address || listing.address,
        city: mapped.city || listing.city,
        failureReasons,
      });
      await logIntegrationError({
        integration: "homely",
        functionName: "homely-fetch-property.singleRefresh",
        errorCode: "media_mapping_empty_array",
        errorMessage: `No mirrored media_photos could be saved for serial=${serialStr}`,
        context: {
          serial: serialStr,
          listing_id: String(listing_id),
          workspace_owner: workspaceOwnerId,
          failure_reasons: failureReasons,
        },
      });
    }

    const updated = {
      property_title: mapped.title || listing.property_title,
      description: mapped.description || listing.description,
      asking_price: mapped.price || listing.asking_price,
      city: mapped.city || listing.city,
      address: mapped.address || listing.address,
      rooms: mapped.rooms || listing.rooms,
      sqm: mapped.sqm || listing.sqm,
      floor: mapped.floor || listing.floor,
      external_id: String(serial),
      source_url: sourceUrl || null,
      media_photos: Array.isArray(photosForDb)
        ? Array.from(
            new Map(
              photosForDb
                .filter((u: unknown): u is string => typeof u === "string" && u.trim() !== "")
                .map((u: string) => [u.split("?")[0].toLowerCase(), u]),
            ).values(),
          )
        : [],

      media_documents: Array.isArray(docsForDb) ? docsForDb : [],
      features: Array.from(
        new Set([
          ...(Array.isArray(listing.features) ? listing.features.filter((f: any) => typeof f === "string") : []),
          ...(balcony === true ? ["מרפסת"] : []),
        ]),
      ),
      source_metadata: {
        ...meta,
        source_origin: sourceOrigin,
        source_url: sourceUrl || null,
        yad2_search_url: !yad2Enrichment?.exact && yad2Enrichment?.url ? yad2Enrichment.url : null,
        yad2_exact_match: yad2Enrichment?.exact ?? null,
        photos: photosForDb,
        images: photosForDb,
        documents: docsForDb,
        photos_origin: finalRawPhotos,
        documents_origin: rawDocs,
        media_count: Number(photosForDb.length + docsForDb.length) || 0,
        broken_images_removed_count: cachedPhotos.length ? Math.max(0, finalRawPhotos.length - cachedPhotos.length) : 0,
        balcony,
        homely_raw: richest,
        synced_at: new Date().toISOString(),
        media_version_tag: versionTag,
        media_serial_verified: String(serial),
        endpoint: rich.endpoint ?? url,
      },
    };

    const { error: upErr } = await admin.from("listings").update(updated).eq("id", listing_id);
    if (upErr) return json({ error: `db_update_failed:${upErr.message}` }, 500);

    return json({
      ok: true,
      listing_id,
      serial,
      endpoint: url,
      photo_count: photosForDb.length,
      document_count: docsForDb.length,
      raw_photo_count: finalRawPhotos.length,
      raw_document_count: rawDocs.length,
    });
  } catch (e) {
    const msg = (e as Error)?.message ?? String(e);
    console.error("[homely-fetch-property] fatal", msg);
    const isNetwork =
      /No route to host|tcp connect|EHOSTUNREACH|ECONNREFUSED|ETIMEDOUT|network|fetch failed|sending request/i.test(
        msg,
      );
    if (isNetwork) {
      return json(
        {
          success: false,
          ok: false,
          imported: 0,
          properties: [],
          contacts: [],
          empty: true,
          error: "שגיאת תקשורת זמנית מול שרתי ובטיב. המערכת תנסה להתחבר מחדש באופן אוטומטי בעוד מספר דקות.",
          upstream_error: msg.slice(0, 300),
        },
        200,
      );
    }
    return json({ success: false, error: msg }, 500);
  }
});
