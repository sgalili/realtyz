import { mergeScannedMarketListing } from '../_shared/marketListingMerge.ts';
import { buyerFactEnrichmentCandidates } from '../_shared/buyerFactEnrichment.ts';
// yad2-unlocker
// Scrapes Yad2 real-estate pages via the Bright Data Web Unlocker REST API
// (https://api.brightdata.com/request) with zone "web_unlocker4". Bypasses bot/CAPTCHA
// automatically. Handles both single item URLs and search-results URLs.
//
// Request body:
//   { "url": "https://www.yad2.co.il/realestate/item/xxxxx" }        // single
//   { "url": "https://www.yad2.co.il/realestate/forsale?city=6400", "limit": 40 }  // search
//
// Credential: BRIGHT_DATA_API_KEY (existing BRIGHTDATA_API_TOKEN remains supported).
// Web Unlocker zone is web_unlocker4; Browser API credentials remain separate.

import { residentialImportRejection } from "../_shared/residentialImport.ts";
import { corsHeaders } from '../_shared/cors.ts';
import { cleanSqm } from "../_shared/measures.ts";
import { createClient } from "npm:@supabase/supabase-js@2.49.4";
import * as cheerio from "npm:cheerio@1.0.0-rc.12";
import puppeteer from "npm:puppeteer-core@22.15.0";
import { isBoilerplateDescription } from "../_shared/descriptionFilter.ts";
import { factsFromDescription, mergeDescriptionFacts } from "../_shared/descriptionFacts.ts";
/** Every imported ad: what its free text says becomes structured values too. */
function withDescriptionFacts<T extends Record<string, any>>(row: T): T {
  return mergeDescriptionFacts(row as any, factsFromDescription(row.long_description, row.description, row.short_description)) as T;
}
import { extractYad2Publisher, extractYad2PublisherHtml } from "../_shared/yad2Publisher.ts";
import { agencyUrl, isAgencyProfileUrl, parseAgencies, parseAgencyProfile } from '../_shared/yad2Agencies.ts';
import { classifyListingMedia, matchesAdvertiser } from "../_shared/listingMediaVision.ts";
import { trackScraping, recordCacheHit } from '../_shared/scrapingAudit.ts';
import { BRIGHT_DATA_TIMEOUT_MS, BRIGHT_DATA_WORKER_BUDGET_MS, logProviderFailure, logUnlockerRequest, logUnlockerResponse, redactDiagnostic } from '../_shared/brightDataDiagnostics.ts';
import { createProviderPacer, ProviderRateLimitError, retryAfterMs } from '../_shared/brightDataThrottle.ts';
import { WEB_UNLOCKER_ZONE, unlockerRequestOptions, rotationDiagnostics } from '../_shared/brightDataRotation.ts';
import { IMPORT_DISCOVERY_BUDGET_MS } from '../_shared/importScanPolicy.ts';
import { BUYER_FEED_BUDGET_MS, shouldEnrichSearchGallery } from '../_shared/buyerSearchPolicy.ts';
import { reportDeployed } from "../_shared/deployMark.ts";
reportDeployed("yad2-unlocker", "2026-12-30b");
const paceProvider = createProviderPacer();
let providerRateLimit: ProviderRateLimitError | null = null;

const SUPABASE_URL = Deno.env.get("SUPABASE_URL") ?? "";
const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
const ANON_KEY = Deno.env.get("SUPABASE_ANON_KEY") ?? "";
const BD_TOKEN = Deno.env.get("BRIGHT_DATA_API_KEY")?.trim() || Deno.env.get("BRIGHTDATA_API_TOKEN")?.trim() || "";
// Two DIFFERENT Bright Data products are in play and they are not interchangeable:
//   * Web Unlocker zone  -> REST https://api.brightdata.com/request  ("web_unlocker4")
//   * Browser API zone   -> WS puppeteer endpoint                    (zone "yad2")
// Pointing the REST call at the Browser API zone returns 200 with an empty
// body + x-brd-err-code: client_10090, which is what made every Yad2 search
// silently return zero rows.
const BD_ZONE = (Deno.env.get('BRIGHTDATA_UNLOCKER_ZONE') ?? Deno.env.get('BRIGHTDATA_ZONE') ?? WEB_UNLOCKER_ZONE).trim();
const BD_WS = Deno.env.get("BRIGHTDATA_WS_ENDPOINT") ?? "";


type DealType = "sale" | "rent";

// Yad2 uses numeric area+city codes for its structured search filters.
// This table mirrors yad2-search/index.ts and covers Udi's primary zones
// plus the major Israeli cities TORAFF users search most often. When a
// city isn't listed we fall back to a `text` query.
const YAD2_CITY_CODES: Record<string, { area: string; city: string }> = {
  "הרצליה": { area: "18", city: "6400" },
  "רמת השרון": { area: "18", city: "2650" },
  "תל אביב": { area: "2", city: "5000" },
  "תל אביב-יפו": { area: "2", city: "5000" },
  "רמת גן": { area: "3", city: "8600" },
  "גבעתיים": { area: "3", city: "6300" },
  "רעננה": { area: "18", city: "8700" },
  "כפר סבא": { area: "18", city: "6900" },
  "נתניה": { area: "19", city: "7400" },
  "פתח תקווה": { area: "3", city: "7900" },
  "ראשון לציון": { area: "5", city: "8300" },
  "חולון": { area: "5", city: "6600" },
  "בת ים": { area: "5", city: "6200" },
  "חיפה": { area: "75", city: "4000" },
  "ירושלים": { area: "1", city: "3000" },
  "באר שבע": { area: "7", city: "9000" },
  "מודיעין": { area: "1", city: "1200" },
  "אשדוד": { area: "6", city: "0070" },
};


function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

function detectDealType(url: string): DealType {
  const u = url.toLowerCase();
  if (/\/(forrent|rent)(\b|\/|\?)/.test(u) || /realestate\/rent/.test(u) || /[?&#]deal=rent\b/.test(u)) return "rent";
  return "sale";
}

// Yad2 item URLs (/realestate/item/<id>) carry no deal segment, so read the
// ad's own data: explicit deal fields, rent breadcrumbs/links or monthly price.
function detectItemDealType(html: string, srcUrl: string, ad?: any): DealType {
  if (detectDealType(srcUrl) === "rent") return "rent";
  const field = String(ad?.dealType ?? ad?.deal_type ?? ad?.adType ?? ad?.metaData?.dealType ?? ad?.categoryName ?? "").toLowerCase();
  if (/rent|השכרה|שכירות/.test(field)) return "rent";
  if (/sale|forsale|מכירה/.test(field)) return "sale";
  if (/"(?:dealType|deal_type|adType)"\s*:\s*"(?:rent|forrent)"/i.test(html)) return "rent";
  if (/"(?:dealType|deal_type|adType)"\s*:\s*"(?:sale|forsale)"/i.test(html)) return "sale";
  if (/realestate\/(?:for)?rent[/"?]/i.test(html) && !/realestate\/forsale[/"?]/i.test(html)) return "rent";
  if (/להשכרה|₪\s*\/?\s*לחודש|שכר דירה/.test(html) && !/למכירה/.test(html)) return "rent";
  return "sale";
}

function toInt(v: unknown): number | null {
  if (v == null) return null;
  const n = Number(String(v).replace(/[^\d.-]/g, ""));
  return Number.isFinite(n) ? Math.round(n) : null;
}
function toNum(v: unknown): number | null {
  if (v == null) return null;
  const n = Number(String(v).replace(/[^\d.,-]/g, "").replace(",", "."));
  return Number.isFinite(n) ? n : null;
}
function clean(s: string | null | undefined): string | null {
  const t = (s ?? "").replace(/\u00a0/g, " ").replace(/\s+/g, " ").trim();
  return t || null;
}


// HTTP/1.1-pinned client for api.brightdata.com (see brightDataRequest below).
// `Deno.createHttpClient` is unstable-gated; guard so the function still boots
// if the runtime doesn't expose it.
let bdHttpClient: unknown = null;
try {
  const create = (Deno as unknown as {
    createHttpClient?: (o: Record<string, unknown>) => unknown;
  }).createHttpClient;
  if (typeof create === "function") {
    bdHttpClient = create({ http1: true, http2: false });
    console.log("[yad2-unlocker] using HTTP/1.1-pinned Bright Data client");
  } else {
    console.warn("[yad2-unlocker] Deno.createHttpClient unavailable — using default fetch");
  }
} catch (e) {
  console.warn(`[yad2-unlocker] createHttpClient failed: ${String((e as Error)?.message ?? e)}`);
}


// Bright Data Web Unlocker transport.
//
// NOTE (2026-07 audit): the previous implementation used `node:https`, which in
// the Deno edge runtime resolved with `status=200 bytes=0` for EVERY request —
// the response stream was never delivered, so the parser always saw an empty
// body and every search silently returned zero results. Native `fetch` handles
// TLS/HTTP2 + content-encoding correctly, so we use that instead.
//
// Keep the REST body strictly { zone, url, format: "raw" }.
// Web Unlocker owns target headers, fingerprints and anti-bot handling.
async function brightDataRequest(
  url: string,
): Promise<{ status: number; body: string; bdHeaders: Record<string, string> }> {
  if(providerRateLimit)throw providerRateLimit;

  // api.brightdata.com negotiates HTTP/2, and Deno's h2 client reliably dies
  // with "stream error detected: unspecific protocol error" against it. Pin
  // the connection to HTTP/1.1 via a custom HTTP client when the runtime
  // exposes one; fall back to plain fetch otherwise.
  const started = Date.now();
  let responseStatus: number | undefined;
  try {
  const result = await trackScraping('yad2_extraction', 'rest', url, async () => {
  const res = await paceProvider(()=> {
    logUnlockerRequest(BD_ZONE, url);
    return fetch("https://api.brightdata.com/request", {
    ...unlockerRequestOptions(BD_TOKEN, BD_ZONE, url),
    signal: AbortSignal.timeout(hopTimeoutMs()),
    ...(bdHttpClient ? { client: bdHttpClient } : {}),
  } as RequestInit);
  });
  responseStatus = res.status;
  const body = await res.text();
  logUnlockerResponse(url, res.status, body, Date.now() - started);
  const bdHeaders: Record<string, string> = {};
  for (const [k, v] of res.headers.entries()) {
    if (/^(retry-after|content-type|content-length|content-encoding|x-brd|x-luminati|x-response|x-unblock)/i.test(k)) {
      bdHeaders[k] = v;
    }
  }
  return { status: res.status, body, bdHeaders };
  }, value => ({ status: value.bdHeaders['x-brd-err-code'] ? 403 : value.status, bytes: new TextEncoder().encode(value.body).length }));
  const rotation = rotationDiagnostics(result.bdHeaders['x-brd-debug']);
  console.log('[yad2-unlocker] provider-managed rotation', rotation);
  if (result.status >= 400 || result.bdHeaders['x-brd-err-code'] || Number(result.bdHeaders['x-brd-status-code']) >= 400 || !result.body.trim()) {
    logProviderFailure({ operation: 'rest', url, status: result.status, upstreamStatus: result.bdHeaders['x-brd-status-code'], payload: result.body, error: zoneModeError(result.bdHeaders) ?? 'HTTP/empty upstream response', elapsedMs: Date.now() - started });
  }
  if(result.status===429||result.bdHeaders['x-brd-status-code']==='429') {
    console.warn('[bright-data-429]',JSON.stringify({transport:'web_unlocker',zone:BD_ZONE,url,http_status:result.status,upstream_status:result.bdHeaders['x-brd-status-code']??null,retry_after:result.bdHeaders['retry-after']??null,err_code:result.bdHeaders['x-brd-err-code']??null,err_msg:result.bdHeaders['x-brd-err-msg']??null,elapsed_ms:Date.now()-started}));
    providerRateLimit=new ProviderRateLimitError(retryAfterMs(result.bdHeaders['retry-after']??null));
    throw providerRateLimit;
  }
  return result;
  } catch (error) {
    logProviderFailure({ operation: 'rest', url, status: responseStatus, error, elapsedMs: Date.now() - started });
    throw error;
  }
}

// Bright Data returns 200 with an EMPTY body and an `x-brd-err-code` header
// when the configured zone is the wrong product type. client_10090 =
// "Scraping Browser zone used as a regular proxy" — permanent config error,
// never worth retrying, and the exact reason Yad2 search silently returned
// zero results.
// Once we've seen client_10090 we know the REST Web Unlocker path is dead for
// this deployment. Remember it for the lifetime of the isolate so subsequent
// searches jump straight to the browser transport instead of burning ~4s on
// four guaranteed-to-fail endpoints.
let bdZoneBroken = false;
// Bright Data's residential/Unlocker product refuses gw.yad2.co.il without a
// KYC approval (`policy_20140`). The public www.yad2.co.il HTML IS allowed and
// carries the full feed in __NEXT_DATA__, so once we see this we stop paying
// for gateway attempts on the REST transport and go straight to HTML.
let bdGatewayRestBlocked = false;

function zoneModeError(bdHeaders: Record<string, string>): string | null {
  const code = bdHeaders["x-brd-err-code"] ?? bdHeaders["x-brd-error-code"] ?? "";
  const msg = bdHeaders["x-brd-err-msg"] ?? bdHeaders["x-brd-error"] ?? "";
  if (!code && !msg) return null;
  return `${code || "brd_error"}: ${msg}`;
}



// Rolling trace of every Bright Data hop in the current invocation. Returned
// to the caller so a zero-result search is never silent — you always see the
// exact status codes, byte counts and body previews that produced it.
export type BdTrace = {
  url: string;
  bd_status: number;
  bytes: number;
  content_type?: string;
  preview: string;
  attempt: number;
};
let bdTrace: BdTrace[] = [];
// Absolute per-invocation deadline so no single provider hop can push the
// request past the platform's 150s idle cut-off.
let requestDeadline = Number.POSITIVE_INFINITY;
const hopTimeoutMs = (cap = BRIGHT_DATA_TIMEOUT_MS) => Math.max(1_000, Math.min(cap, requestDeadline - Date.now()));
function withDeadline<T>(p: Promise<T>, ms: number, label: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  return Promise.race([p, new Promise<T>((_, rej) => { timer = setTimeout(() => rej(new Error(`timeout: ${label}`)), ms); })])
    .finally(() => { if (timer !== undefined) clearTimeout(timer); });
}

async function unlock(
  url: string,
  opts: { accept?: string; maxAttempts?: number } = {},
): Promise<string> {
  const isGw = /(^|\/\/)gw\.yad2\.co\.il/i.test(url);
  if (bdZoneBroken && BD_WS) {
    // Known-bad REST zone + a usable browser endpoint: fail instantly so the
    // caller falls through to the Scraping Browser transport.
    throw new Error("brightdata_zone_mode: client_10090 (cached) — skipping REST unlocker");
  }
  if (isGw && bdGatewayRestBlocked) {
    throw new Error("brightdata_kyc_gateway: policy_20140 (cached) — gw.yad2 not allowed on this zone");
  }

  if (!BD_TOKEN) throw new Error("Bright Data API key is not configured (BRIGHT_DATA_API_KEY / BRIGHTDATA_API_TOKEN)");
  const maxAttempts = opts.maxAttempts ?? 4;
  let lastErr: unknown = null;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    if (requestDeadline - Date.now() < 4_000) throw new Error(`timeout: budget exhausted before ${url}`);
    try {
      const { status, body, bdHeaders } = await brightDataRequest(url);
      const zoneErr = zoneModeError(bdHeaders);
      // Explicit Web Unlocker diagnostics — surface Bright Data / Yad2 status
      // and a preview of the upstream body so proxy blocks, CAPTCHAs, and
      // empty gateway payloads are visible in Supabase logs.
      const entry: BdTrace = {
        url,
        bd_status: status,
        bytes: body.length,
        content_type: bdHeaders["content-type"],
        preview: redactDiagnostic(body).slice(0, 300),
        attempt,
      };
      if (bdTrace.length < 20) bdTrace.push(entry);
      console.log(
        `[yad2-unlocker] web-unlocker ${redactDiagnostic(url)} → BD status=${status} bytes=${body.length} ct=${bdHeaders["content-type"] ?? "-"} hdrs=${redactDiagnostic(JSON.stringify(bdHeaders))}`,
      );
      if (zoneErr) {
        // Permanent configuration fault — fail fast so the caller can switch
        // transports instead of burning 4 retries per endpoint.
        if (/client_10090/.test(zoneErr)) bdZoneBroken = true;
        if (/policy_20140|KYC/i.test(zoneErr) && isGw) bdGatewayRestBlocked = true;
        const e = new Error(
          /client_10020|account is suspended/i.test(zoneErr)
            ? 'שירות ייבוא יד2 מושעה עקב חשבון Bright Data לא פעיל'
            : /policy_20140|KYC/i.test(zoneErr)
              ? `brightdata_kyc_gateway: ${zoneErr}`
              : `brightdata_zone_mode: ${zoneErr}`,
        );
        (e as Error & { permanent?: boolean }).permanent = true;
        throw e;
      }

      if (status >= 200 && status < 300) {
        // A 2xx with an empty body means the unlocker handed back nothing —
        // treat it as a failure instead of "0 results", which is what made
        // this pipeline fail silently for so long.
        if (!body.trim()) {
          if (attempt < maxAttempts) {
            console.warn(`[yad2-unlocker] BD 200 but EMPTY body, attempt ${attempt} for ${url}, retrying`);
            await new Promise((r) => setTimeout(r, 600 * attempt));
            continue;
          }
          throw new Error(`Bright Data returned 200 with an empty body for ${url} (zone="${BD_ZONE}")`);
        }
        return body;
      }
      if ((status >= 500 || status === 403) && attempt < maxAttempts) {
        console.warn(`[yad2-unlocker] BD ${status} attempt ${attempt} for ${url}, retrying`);
        await new Promise((r) => setTimeout(r, 500 * attempt));
        continue;
      }
      throw new Error(`Bright Data ${status} for ${url}: ${body.slice(0, 400)}`);
    } catch (e) {
      lastErr = e;
      const msg = String((e as Error)?.message ?? e);
      if ((e as Error & { permanent?: boolean })?.permanent) throw e;
      const transient = /http2|stream error|SendRequest|network|reset|ECONNRESET|EOF|timeout|socket hang up/i.test(msg);
      if (!transient || attempt >= maxAttempts) throw e;
      console.warn(`[yad2-unlocker] transient error attempt ${attempt} for ${url}: ${msg.slice(0, 200)}`);
      await new Promise((r) => setTimeout(r, 600 * attempt));
    }
  }
  throw lastErr instanceof Error ? lastErr : new Error(String(lastErr));
}

// -------- Yad2 internal JSON gateway --------
//
// The Yad2 SPA talks to https://gw.yad2.co.il/*, which returns plain JSON and
// has NO client-side hydration to wait for. We route through Bright Data to
// bypass Radware bot protection but consume the structured payload directly,
// no DOM parsing needed. Two endpoints in priority order:
//   1) https://gw.yad2.co.il/realestate-feed/{forsale|rent}/feed?<qs>
//   2) https://gw.yad2.co.il/feed-search-legacy/realestate/{forsale|rent}?<qs>  (fallback)
// Item detail (single ad):
//   https://gw.yad2.co.il/realestate-feed/item/{token}

function toGatewayFeedUrls(inputUrl: string): string[] {
  const u = new URL(inputUrl);
  const deal: "forsale" | "rent" =
    /forrent|rent/i.test(u.pathname) ? "rent" : "forsale";
  // Preserve the query-string the front-end already built (text=, city=, rooms=, ...).
  const qs = u.search ? u.search : "";
  // Endpoint variants in priority order. The Yad2 SPA currently hits
  // `/realestate-feed/{deal}` (no /feed suffix) — the /feed and
  // /feed-search-legacy paths remain as fallbacks in case Yad2 flips CDN
  // routing again. We try all three so a rename on Yad2's side doesn't
  // silently kill the pipeline.
  return [
    `https://gw.yad2.co.il/realestate-feed/${deal}${qs}`,
    `https://gw.yad2.co.il/realestate-feed/${deal}/feed${qs}`,
    `https://gw.yad2.co.il/feed-search-legacy/realestate/${deal}${qs}`,
  ];
}

function toGatewayItemUrl(inputUrl: string): string | null {
  const m = inputUrl.match(/\/realestate\/item\/(?:[a-z-]+\/)?([a-z0-9]+)/i);
  if (!m) return null;
  return `https://gw.yad2.co.il/realestate-feed/item/${m[1]}`;
}

function normalizePhotoUrl(value: unknown): string | null {
  if (typeof value !== "string") return null;
  let u = value.trim().replace(/\\u002F/g, "/").replace(/&amp;/g, "&");
  if (u.startsWith("//")) u = `https:${u}`;
  if (u.startsWith("/")) u = `https://www.yad2.co.il${u}`;
  if (!/^https?:\/\//i.test(u)) return null;
  if (/placeholder|default|no[-_]?image|sprite|icon|yad2[-_]?logo|blank\.(gif|png|jpg)/i.test(u)) return null;
  const imageLike = /\.(?:jpe?g|png|webp|avif)(?:[?#]|$)/i.test(u) || /(?:img|images|assets)\.yad2\.co\.il/i.test(u);
  return imageLike ? u : null;
}

function pickPhotos(raw: any): string[] {
  const out: string[] = [];
  const seenObjects = new WeakSet<object>();
  const push = (v: unknown) => {
    const u = normalizePhotoUrl(v);
    if (u) out.push(u);
  };
  const walk = (node: unknown, depth = 0) => {
    if (node == null || depth > 8 || out.length > 300) return;
    if (typeof node === "string") {
      push(node);
      const matches = node.match(/(?:https?:)?\/\/[^\s"'<>\\]+(?:\.(?:jpe?g|png|webp|avif)|yad2[^\s"'<>\\]*)[^\s"'<>\\]*/gi) ?? [];
      for (const m of matches) push(m);
      return;
    }
    if (typeof node !== "object") return;
    if (seenObjects.has(node as object)) return;
    seenObjects.add(node as object);
    if (Array.isArray(node)) {
      for (const v of node) walk(v, depth + 1);
      return;
    }
    const rec = node as Record<string, unknown>;
    push(rec.src ?? rec.url ?? rec.image_url ?? rec.imageUrl ?? rec.image ?? rec.photo ?? rec.href);
    for (const v of Object.values(rec)) walk(v, depth + 1);
  };
  walk(raw);
  const seen = new Set<string>();
  return out.filter((u) => {
    const key = u.split("?")[0].replace(/\/+$/, "").toLowerCase();
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

/** Merges every image container Yad2 ships so we keep the FULL gallery. */
function pickAllPhotos(...raws: any[]): string[] {
  const out: string[] = [];
  for (const raw of raws) out.push(...pickPhotos(raw));
  return Array.from(new Set(out)).slice(0, 40);
}

/** Normalises Yad2 availability wording / dates into an ISO date string. */
function pickAvailableFrom(it: any): string | null {
  const raw =
    it?.availableFrom ?? it?.available_from ?? it?.entryDate ?? it?.entry_date ??
    it?.additionalDetails?.entranceDate ?? it?.additionalDetails?.availableFrom ??
    it?.dates?.entrance ?? null;
  if (!raw) return null;
  if (typeof raw === "string") {
    if (/מיידי|immediate|גמיש/i.test(raw)) return new Date().toISOString().slice(0, 10);
    const iso = raw.match(/\d{4}-\d{2}-\d{2}/)?.[0];
    if (iso) return iso;
    const dmy = raw.match(/(\d{1,2})[./](\d{1,2})[./](\d{4})/);
    if (dmy) return `${dmy[3]}-${dmy[2].padStart(2, "0")}-${dmy[1].padStart(2, "0")}`;
    return null;
  }
  const d = new Date(raw);
  return Number.isNaN(d.getTime()) ? null : d.toISOString().slice(0, 10);
}

/** Parses any Yad2 date shape (ISO, dd/MM/yy, dd/MM/yyyy, epoch) to ISO. */
function toIsoDate(raw: unknown): string | null {
  if (raw == null) return null;
  if (typeof raw === "number") {
    const ms = raw < 1e12 ? raw * 1000 : raw;
    const d = new Date(ms);
    return Number.isNaN(d.getTime()) ? null : d.toISOString();
  }
  const s = String(raw).trim();
  if (!s) return null;
  const iso = s.match(/\d{4}-\d{2}-\d{2}(?:[T ][\d:.]+)?/)?.[0];
  if (iso) {
    const d = new Date(iso.replace(" ", "T"));
    if (!Number.isNaN(d.getTime())) return d.toISOString();
  }
  const dmy = s.match(/(\d{1,2})[./](\d{1,2})[./](\d{2,4})/);
  if (dmy) {
    const yy = dmy[3].length === 2 ? `20${dmy[3]}` : dmy[3];
    const d = new Date(`${yy}-${dmy[2].padStart(2, "0")}-${dmy[1].padStart(2, "0")}T00:00:00Z`);
    if (!Number.isNaN(d.getTime())) return d.toISOString();
  }
  const d = new Date(s);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

/**
 * Original publication date of the ad ("פורסם ב-"), plus the last source
 * update. Yad2 exposes these under `dates.*` on the gateway feed and as free
 * text on the rendered item page.
 */
function pickListingDates(it: any): { published_at: string | null; updated_at_source: string | null } {
  const dts = it?.dates ?? it?.date ?? {};
  const published = toIsoDate(
    dts?.createdAt ?? dts?.created_at ?? dts?.publishedAt ?? dts?.published_at ??
    dts?.uploadDate ?? dts?.upload_date ?? dts?.firstPublished ??
    it?.createdAt ?? it?.created_at ?? it?.publishedAt ?? it?.published_at ??
    it?.uploadDate ?? it?.upload_date ?? it?.date_added ?? it?.metaData?.publishedAt ?? null,
  );
  const updated = toIsoDate(
    dts?.updatedAt ?? dts?.updated_at ?? dts?.modifiedAt ?? dts?.lastUpdated ??
    it?.updatedAt ?? it?.updated_at ?? it?.date_modified ?? null,
  );
  return { published_at: published, updated_at_source: updated };
}

/** "פורסם ב 18/07/26" fallback straight off the rendered item page. */
function publishedFromText(text: string | null | undefined): string | null {
  if (!text) return null;
  const m = String(text).match(/פורסם\s*ב[-\s]*(\d{1,2}[./]\d{1,2}[./]\d{2,4})/);
  return m ? toIsoDate(m[1]) : null;
}

/** Last-resort house/apartment numbers parsed out of the ad's address text. */
function addressNumbersFromText(...texts: Array<string | null | undefined>): {
  house_number: string | null;
  apartment_number: string | null;
} {
  let house: string | null = null;
  let apt: string | null = null;
  for (const t of texts) {
    const s = String(t ?? "").replace(/\s+/g, " ").trim();
    if (!s) continue;
    if (!apt) {
      const m = s.match(/(?:דירה|דירת|יח["׳']?|apt\.?|apartment|unit|#)\s*(\d{1,4}[א-תA-Za-z]?)/i);
      if (m) apt = m[1];
    }
    if (!house) {
      const head = s.split(/(?:,|\s)+(?:דירה|דירת|יח["׳']?|apt\.?|apartment|unit|#)/i)[0]
        // Never mistake a unit value (חדרים / מ"ר / קומה) for a house number.
        .replace(/\d+(?:[.,]\d+)?\s*(?:חדרים|חדר|מ["״׳]?ר|מטר|קומה|קומות)/g, " ");
      const m = head.match(/(?:^|[^\d])(\d{1,4}[א-תA-Za-z]?)(?!\s*(?:חדרים|חדר|מ["״׳]?ר|קומה))(?:\s|,|$)/);
      if (m) house = m[1];
    }
    if (house && apt) break;
  }
  return { house_number: house, apartment_number: apt };
}



/** Collects every scalar custom attribute Yad2 exposes for the ad. */
function pickAttributes(it: any): Record<string, unknown> {
  const attrs: Record<string, unknown> = {};
  const merge = (src: any) => {
    if (!src || typeof src !== "object" || Array.isArray(src)) return;
    for (const [k, v] of Object.entries(src)) {
      if (v == null || v === "") continue;
      if (typeof v === "object") continue;
      attrs[k] = v;
    }
  };
  merge(it?.additionalDetails);
  merge(it?.additionalDetails?.property);
  merge(it?.metaData);
  merge(it?.inProperty);
  merge(it?.propertyDetails);
  const propertyType = it?.property_type ?? it?.propertyType?.text ?? it?.assetType?.text ?? it?.category?.subCategory?.text;
  if (typeof propertyType === 'string' && propertyType.trim()) attrs.property_type = propertyType.trim();
  if (Array.isArray(it?.tags)) attrs.tags = it.tags.map((t: any) => (typeof t === "string" ? t : t?.name)).filter(Boolean);
  if (Array.isArray(it?.inProperty)) {
    attrs.in_property = it.inProperty.map((t: any) => (typeof t === "string" ? t : t?.name ?? t?.key)).filter(Boolean);
  }
  delete (attrs as any).images;
  delete (attrs as any).coverImage;
  return attrs;
}

/** Latitude / longitude from any of Yad2's coordinate shapes. */
function pickCoords(it: any): { lat: number | null; lng: number | null } {
  const cands = [
    it?.address?.coords,
    it?.address?.coordinates,
    it?.coords,
    it?.coordinates,
    it?.location,
    it?.metaData?.coords,
    it,
  ];
  for (const c of cands) {
    if (!c || typeof c !== "object") continue;
    const lat = toNum(c.lat ?? c.latitude ?? c.y ?? null);
    const lng = toNum(c.lon ?? c.lng ?? c.long ?? c.longitude ?? c.x ?? null);
    if (lat != null && lng != null && Math.abs(lat) <= 90 && Math.abs(lng) <= 180 && (lat !== 0 || lng !== 0)) {
      return { lat, lng };
    }
  }
  return { lat: null, lng: null };
}

/**
 * House number (מספר בית) + apartment number (מספר דירה). Yad2 exposes these
 * under `address.house.{number,floor,apartment}` on the item feed, and only as
 * free text inside the street line on some legacy shapes.
 */
function pickAddressNumbers(it: any, addressText?: string | null): {
  house_number: string | null;
  apartment_number: string | null;
} {
  const pick = (...vals: any[]): string | null => {
    for (const v of vals) {
      if (v == null) continue;
      const s = String(v).trim();
      if (s && s !== "0" && s.toLowerCase() !== "null") return s;
    }
    return null;
  };
  const h = it?.address?.house ?? it?.house ?? {};
  let house = pick(
    h?.number, h?.houseNumber, h?.house_number,
    it?.address?.houseNumber, it?.address?.house_number, it?.address?.number,
    it?.houseNumber, it?.house_number, it?.streetNumber, it?.street_number,
    it?.additionalDetails?.houseNumber, it?.additionalDetails?.house_number,
  );
  let apt = pick(
    h?.apartment, h?.apartmentNumber, h?.apartment_number, h?.flat, h?.unit,
    it?.address?.apartmentNumber, it?.address?.apartment_number, it?.address?.apartment,
    it?.apartmentNumber, it?.apartment_number, it?.apartment, it?.unit, it?.unitNumber,
    it?.additionalDetails?.apartmentNumber, it?.additionalDetails?.apartment_number,
  );

  // Deep key hunt across the whole payload (endpoint shapes vary a lot).
  if (!house) house = normNum(deepFindByKey(it, HOUSE_NUM_KEY_RE));
  if (!apt) apt = normNum(deepFindByKey(it, APT_NUM_KEY_RE));

  const addr = clean(addressText ?? it?.address?.street?.text ?? it?.street ?? null) ?? "";
  if (!apt) {
    const marked = addr.match(/(?:דירה|דירת|יח["׳']?|apt\.?|apartment|unit|#)\s*(\d{1,4}[א-תA-Za-z]?)/i);
    if (marked) apt = marked[1];
    else {
      // Bare second numeric group: "הפסנתר 8 16" → apartment 16.
      const tail = addr.match(/\d{1,4}[א-תA-Za-z]?\s+(\d{1,4}[א-תA-Za-z]?)\s*$/);
      if (tail) apt = tail[1];
    }
  }
  if (!house) {
    const head = addr.split(/(?:,|\s)+(?:דירה|דירת|יח["׳']?|apt\.?|apartment|unit|#)/i)[0];
    const m = head.match(/(\d{1,4}[א-תA-Za-z]?)(?=\s|,|$)/);
    if (m) house = m[1];
  }
  return { house_number: house, apartment_number: apt };
}

/** Accepts only short, number-like values (Yad2 sometimes nests {value:"12"}). */
function normNum(v: unknown): string | null {
  if (v == null || typeof v === "object") return null;
  const s = String(v).trim();
  if (!s || s === "0" || s.toLowerCase() === "null") return null;
  return /^\d{1,4}[א-תA-Za-z]?$/.test(s) ? s : null;
}

const HOUSE_NUM_KEY_RE = /^(house_?number|houseNum|building_?number|street_?number|bldg_?number)$/i;
const APT_NUM_KEY_RE = /^(apartment_?number|apartmentNum|apt_?number|flat_?number|unit_?number)$/i;

/**
 * DOM fallback: Yad2 renders the address in the item header (h1 / address
 * breakdown) and repeats מספר בית / מספר דירה inside the details rows.
 */
function addressNumbersFromHtml($: any, bodyText: string): {
  house_number: string | null;
  apartment_number: string | null;
} {
  let house: string | null = null;
  let apt: string | null = null;
  if ($) {
    const headerSelectors = [
      "h1",
      '[data-testid="address"]',
      '[data-nagish="item-address"]',
      '[class*="address" i]',
      '[class*="title" i] h1',
      "header h1",
    ];
    for (const sel of headerSelectors) {
      if (house && apt) break;
      try {
        $(sel).each((_: number, el: any) => {
          if (house && apt) return;
          const t = clean($(el).text());
          if (!t || t.length > 160) return;
          const n = pickAddressNumbers({}, t);
          house = house ?? n.house_number;
          apt = apt ?? n.apartment_number;
        });
      } catch { /* ignore */ }
    }
    // Explicit labelled rows anywhere in the details tables.
    try {
      $("li,tr,dl,div,span").each((_: number, el: any) => {
        if (house && apt) return;
        const t = clean($(el).text());
        if (!t || t.length > 60) return;
        if (!house) {
          const m = t.match(/מספר\s*(?:בית|בנין|בניין)\s*[:\-]?\s*(\d{1,4}[א-ת]?)/);
          if (m) house = m[1];
        }
        if (!apt) {
          const m = t.match(/(?:מספר\s*דירה|דירה\s*מס['׳]?)\s*[:\-]?\s*(\d{1,4}[א-ת]?)/);
          if (m) apt = m[1];
        }
      });
    } catch { /* ignore */ }
  }
  const txt = String(bodyText ?? "").replace(/\s+/g, " ");
  if (!house) house = txt.match(/מספר\s*(?:בית|בנין|בניין)\s*[:\-]?\s*(\d{1,4}[א-ת]?)/)?.[1] ?? null;
  if (!apt) apt = txt.match(/(?:מספר\s*דירה|דירה\s*מס['׳]?)\s*[:\-]?\s*(\d{1,4}[א-ת]?)/)?.[1] ?? null;
  return { house_number: house, apartment_number: apt };
}

/**
 * DOM fallback for the money rows Yad2 prints under "פרטים נוספים":
 * ארנונה, ועד בית, מספר תשלומים, and the entrance date.
 */
function financialsFromHtml($: any, bodyText: string): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  const txt = String(bodyText ?? "").replace(/\u00a0/g, " ").replace(/\s+/g, " ");
  const grab = (re: RegExp): string | null => {
    const m = txt.match(re);
    return m ? m[1].replace(/,/g, "").trim() : null;
  };
  // Label/value pairs first — cheaper and far more accurate than page-wide regex.
  if ($) {
    try {
      $("li,tr,dl,div").each((_: number, el: any) => {
        const t = clean($(el).text());
        if (!t || t.length > 80) return;
        const pair = (label: RegExp, key: string) => {
          if (out[key] != null) return;
          const m = t.match(label);
          if (m) out[key] = m[1].replace(/,/g, "").trim();
        };
        pair(/ארנונה[^\d]{0,12}([\d,]{2,9})/, "arnona");
        pair(/ועד\s*בית[^\d]{0,12}([\d,]{1,7})/, "vaadBayit");
        pair(/(?:מספר\s*תשלומים|תשלומים)[^\d]{0,12}(\d{1,2})/, "paymentsCount");
      });
    } catch { /* ignore */ }
  }
  if (out.arnona == null) { const v = grab(/ארנונה[^\d]{0,12}([\d,]{2,9})/); if (v) out.arnona = v; }
  if (out.vaadBayit == null) { const v = grab(/ועד\s*בית[^\d]{0,12}([\d,]{1,7})/); if (v) out.vaadBayit = v; }
  if (out.paymentsCount == null) { const v = grab(/(?:מספר\s*תשלומים|תשלומים)[^\d]{0,12}(\d{1,2})/); if (v) out.paymentsCount = v; }
  const entrance = txt.match(/תאריך\s*כניסה\s*[:\-]?\s*([^|<]{3,24}?)(?:\s{2,}|$|\s(?:ארנונה|ועד|מספר))/);
  if (entrance) out.entranceDate = entrance[1].trim();
  return out;
}


/**
 * "על הנכס" — Yad2 hides the free-text description under several different
 * keys depending on the endpoint/version (`description`, `info_text`,
 * `freeText`, `adDescription`, `metaData.longDescription`, ...). Walk the
 * whole payload and keep the longest human-looking text we find so the
 * description is never lost.
 *
 * Guard: SEO / meta / breadcrumb blocks contain long *location* strings
 * ("דירה למכירה ברחוב ... הרצליה | יד2") that used to win the "longest text"
 * race and replace the real description. Those keys and value shapes are
 * rejected outright.
 */
const DESC_KEY_RE = /(description|info_?text|free_?text|about|remarks|comments?|body_?text|ad_?text)/i;
const DESC_KEY_DENY_RE = /(seo|meta_?title|metaDescription|og_?|breadcrumb|share|canonical|page_?title|schema|alt|image|agency|office|contact|category|sub_?title|short)/i;
const DESC_VALUE_DENY_RE =
  /(יד ?2|yad2\.co\.il|\|\s*יד|כל הזכויות שמורות|לוח מודעות|נדל"ן\s*[-|]|תנאי שימוש|מדיניות פרטיות)/i;

/** Location-ish boilerplate, e.g. "דירה למכירה, הרצליה, בן יהודה 27". */
function looksLikeLocationString(v: string): boolean {
  if (/[.!?]/.test(v) && v.length > 80) return false; // real prose
  const commas = (v.match(/,/g) ?? []).length;
  if (commas >= 2 && v.length < 120) return true;
  return /^(דירה|בית|פנטהאוז|מגרש|נכס)\s+(למכירה|להשכרה)\b/.test(v) && v.length < 120;
}

function deepDescription(obj: any, depth = 0): string | null {
  if (!obj || depth > 6) return null;
  let best: string | null = null;
  const consider = (s: unknown) => {
    const v = clean(typeof s === "string" ? s : null);
    if (!v || v.length < 25) return;
    if (/^https?:\/\//i.test(v)) return;
    if (DESC_VALUE_DENY_RE.test(v)) return;
    if (isBoilerplateDescription(v)) return; // cookie banners / legal boilerplate
    if (looksLikeLocationString(v)) return;
    if (!best || v.length > best.length) best = v;
  };
  if (Array.isArray(obj)) {
    for (const x of obj) {
      const found = deepDescription(x, depth + 1);
      consider(found);
    }
    return best;
  }
  if (typeof obj !== "object") return null;
  for (const [k, v] of Object.entries(obj)) {
    if (DESC_KEY_DENY_RE.test(k)) continue;
    if (typeof v === "string") {
      if (DESC_KEY_RE.test(k)) consider(v);
    } else if (v && typeof v === "object") {
      consider(deepDescription(v, depth + 1));
    }
  }
  return best;
}

/** HTML fallback: pull the text that sits under the "על הנכס" heading. */
function descriptionFromHtml($: any): string | null {
  if (!$) return null;
  const accept = (s: string | null | undefined, min = 25): string | null => {
    const v = clean(s ?? null);
    if (!v || v.length < min) return null;
    if (DESC_VALUE_DENY_RE.test(v)) return null;
    if (isBoilerplateDescription(v)) return null; // cookie banners / legal boilerplate
    if (looksLikeLocationString(v)) return null;
    return v.replace(/^על הנכס\s*/, "").trim() || null;
  };

  // 1. Exact "על הנכס" heading → its sibling / container body. This is the
  //    authoritative block; never fall through to generic text if it exists.
  try {
    let exact: string | null = null;
    $("h1,h2,h3,h4,span,div").each((_: number, el: any) => {
      if (exact) return;
      const node = $(el);
      const heading = clean(node.text());
      if (!heading || !/^על הנכס\s*$/.test(heading)) return;
      exact =
        accept(node.next().text()) ||
        accept(node.parent().next().text()) ||
        accept(node.parent().text());
    });
    if (exact) return exact;
  } catch { /* cheerio shape mismatch — ignore */ }

  // 2. Explicit description containers.
  try {
    let byTestId: string | null = null;
    $('[data-testid*="description" i], [class*="description" i], [class*="about" i]').each(
      (_: number, el: any) => {
        const body = accept($(el).text(), 40);
        if (body && (!byTestId || body.length > byTestId.length)) byTestId = body;
      },
    );
    if (byTestId) return byTestId;
  } catch { /* ignore */ }

  // 3. Last resort: longest paragraph-like block on the page.
  let found: string | null = null;
  try {
    $("p").each((_: number, el: any) => {
      const body = accept($(el).text(), 60);
      if (body && (!found || body.length > found.length)) found = body;
    });
  } catch { /* ignore */ }
  return found;
}

/**
 * Recursively hunt a numeric/short-text value by key across the whole payload.
 * Yad2 nests ארנונה / ועד בית / מספר תשלומים under different parents per
 * endpoint (`additionalDetails`, `priceDetails`, `payments`, `terms`, ...).
 */
function deepFindByKey(obj: any, keyRe: RegExp, depth = 0): unknown {
  if (!obj || typeof obj !== "object" || depth > 6) return null;
  const entries = Array.isArray(obj) ? obj.map((v, i) => [String(i), v] as const) : Object.entries(obj);
  for (const [k, v] of entries) {
    if (keyRe.test(k)) {
      if (v == null || v === "") continue;
      if (typeof v === "object") {
        const inner = (v as any).value ?? (v as any).text ?? (v as any).amount ?? (v as any).price;
        if (inner != null && inner !== "" && typeof inner !== "object") return inner;
        continue;
      }
      return v;
    }
  }
  for (const [, v] of entries) {
    if (v && typeof v === "object") {
      const found = deepFindByKey(v, keyRe, depth + 1);
      if (found != null && found !== "") return found;
    }
  }
  return null;
}

const ARNONA_KEY_RE = /^(arnona|municipal_?tax|propertyTax|city_?tax)$/i;
const VAAD_KEY_RE = /^(vaad_?bayit|house_?committee|houseCommitteeFee|maintenance_?fee|committee)$/i;
const PAYMENTS_KEY_RE = /^(payments_?count|num_?of_?payments|numberOfPayments|paymentsNumber|monthly_?payments)$/i;


/** "פירוט הריהוט" — furniture inventory block. */
function pickFurniture(it: any): Record<string, unknown> {
  const src =
    it?.furniture ?? it?.additionalDetails?.furniture ?? it?.inProperty?.furniture ??
    it?.propertyDetails?.furniture ?? null;
  const out: Record<string, unknown> = {};
  if (src && typeof src === "object" && !Array.isArray(src)) {
    for (const [k, v] of Object.entries(src)) {
      if (v == null || v === "") continue;
      out[k] = typeof v === "object" ? JSON.stringify(v) : v;
    }
  } else if (Array.isArray(src)) {
    out.items = src.map((x: any) => (typeof x === "string" ? x : x?.name ?? x?.text ?? x?.key)).filter(Boolean);
  } else if (typeof src === "string" && src.trim()) {
    out.note = src.trim();
  }
  const note = clean(it?.furnitureDescription ?? it?.additionalDetails?.furnitureDescription ?? null);
  if (note) out.note = note;
  return out;
}

/** "פרטים נוספים" — elevator / parking / MAMAD / balcony style specs. */
function pickAdditionalDetails(it: any): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  const collect = (src: any) => {
    if (!src) return;
    if (Array.isArray(src)) {
      for (const x of src) {
        if (typeof x === "string") out[x] = true;
        else if (x && typeof x === "object") {
          const key = x.key ?? x.name ?? x.title ?? x.label;
          if (key) out[String(key)] = x.value ?? x.text ?? true;
        }
      }
      return;
    }
    if (typeof src === "object") {
      for (const [k, v] of Object.entries(src)) {
        if (v == null || v === "" || typeof v === "object") continue;
        out[k] = v;
      }
    }
  };
  collect(it?.inProperty);
  collect(it?.additionalDetails?.property);
  collect(it?.additionalDetails);
  collect(it?.propertyDetails);
  collect(it?.tags);
  collect(it?.metaData?.additionalDetails);
  collect(it?.priceDetails);
  collect(it?.payments);

  // Canonical Yad2 secondary fields — guaranteed present when the source has
  // them, whatever key shape the endpoint used.
  const first = (...vals: any[]) => {
    for (const v of vals) {
      if (v == null || v === "" || typeof v === "object") continue;
      return v;
    }
    return null;
  };
  const ad = it?.additionalDetails ?? {};
  const canon: Record<string, unknown> = {
    floor: first(out.floor, ad.floor, it?.floor, it?.address?.house?.floor),
    totalFloors: first(out.totalFloors, ad.totalFloors, ad.buildingTopFloor, it?.buildingTopFloor, it?.totalFloors),
    parkingSpacesCount: first(out.parkingSpacesCount, ad.parkingSpacesCount, ad.parkingQuantity, it?.parking, it?.parkingSpaces),
    balconiesCount: first(out.balconiesCount, ad.balconiesCount, ad.balconies, it?.balconies),
    propertyCondition: first(
      out.propertyCondition,
      ad.propertyCondition?.text, ad.propertyCondition,
      it?.propertyCondition?.text, it?.propertyCondition,
      it?.assetCondition,
    ),
    squareMeterBuild: first(out.squareMeterBuild, ad.squareMeterBuild, ad.squareMeter, it?.square_meters),
    arnona: first(out.arnona, ad.arnona, ad.municipalTax, it?.arnona, it?.municipalTax, it?.taxes, deepFindByKey(it, ARNONA_KEY_RE)),
    vaadBayit: first(out.vaadBayit, ad.vaadBayit, ad.houseCommittee, it?.houseCommittee, it?.vaadBayit, deepFindByKey(it, VAAD_KEY_RE)),
    paymentsCount: first(out.paymentsCount, ad.paymentsCount, ad.numOfPayments, it?.numOfPayments, deepFindByKey(it, PAYMENTS_KEY_RE)),
    entranceDate: first(out.entranceDate, ad.entranceDate, it?.entranceDate, it?.dates?.entrance),
    yearBuilt: first(out.yearBuilt, ad.yearBuilt, ad.buildingYear, it?.buildingYear),
  };
  for (const [k, v] of Object.entries(canon)) {
    if (v == null || v === "") continue;
    out[k] = v;
  }

  delete (out as any).images;
  delete (out as any).coverImage;
  return out;
}

/** Value-history graph points Yad2 renders on the item page. */
function pickPriceHistory(it: any): Array<{ date: string | null; price: number | null; label?: string }> {
  const src =
    it?.priceHistory ?? it?.price_history ?? it?.priceList ?? it?.pricesHistory ??
    it?.metaData?.priceHistory ?? it?.valueHistory ?? it?.graph?.points ?? null;
  if (!Array.isArray(src)) return [];
  const out: Array<{ date: string | null; price: number | null; label?: string }> = [];
  for (const p of src) {
    if (!p) continue;
    if (typeof p === "number") { out.push({ date: null, price: Math.round(p) }); continue; }
    if (typeof p !== "object") continue;
    const price = toInt(p.price ?? p.value ?? p.y ?? p.amount ?? null);
    const rawDate = p.date ?? p.updatedAt ?? p.timestamp ?? p.x ?? p.label ?? null;
    let date: string | null = null;
    if (rawDate != null) {
      const s = String(rawDate);
      const iso = s.match(/\d{4}-\d{2}-\d{2}/)?.[0];
      if (iso) date = iso;
      else {
        const dmy = s.match(/(\d{1,2})[./](\d{1,2})[./](\d{4})/);
        if (dmy) date = `${dmy[3]}-${dmy[2].padStart(2, "0")}-${dmy[1].padStart(2, "0")}`;
        else {
          const d = new Date(rawDate as any);
          if (!Number.isNaN(d.getTime())) date = d.toISOString().slice(0, 10);
        }
      }
    }
    if (price == null && date == null) continue;
    out.push({ date, price, label: typeof p.label === "string" ? p.label : undefined });
  }
  return out.slice(0, 40);
}

function feedItemToScraped(it: any, dealType: DealType): Scraped | null {
  const token = it?.token ?? it?.orderId ?? it?.order_id ?? it?.adNumber ?? it?.id ?? null;
  if (!token || typeof token !== "string") return null;
  const href = `https://www.yad2.co.il/realestate/item/${token}`;

  const priceRaw = it?.price ?? it?.priceInShekels ?? it?.metaData?.price ?? null;
  const rooms = toNum(it?.additionalDetails?.roomsCount ?? it?.rooms ?? it?.Rooms_text ?? it?.row_3);
  const sqm = cleanSqm(it?.additionalDetails?.squareMeter ?? it?.square_meters ?? it?.SquareMeter);
  const floor = toInt(it?.additionalDetails?.floor ?? it?.floor);

  const city = clean(it?.address?.city?.text ?? it?.city ?? it?.city_text ?? it?.row_4);
  const neighborhood = clean(it?.address?.neighborhood?.text ?? it?.neighborhood ?? it?.neighborhood_text);
  const address = clean(it?.address?.street?.text ?? it?.street ?? it?.row_2);

  // Full gallery, not just the cover thumbnail.
  const photos = pickAllPhotos(
    it?.metaData?.images,
    it?.images,
    it?.image,
    it?.metaData?.coverImage,
    it?.gallery,
    it?.imagesUrls,
    it?.images?.images,
    it?.media,
    it?.image_urls,
    it?.metaData?.imagesUrls,
  );

  const shortDesc = clean(it?.info_text ?? it?.subtitle ?? it?.metaData?.description ?? null);
  const longDesc = clean(it?.description ?? it?.metaData?.longDescription ?? it?.freeText ?? null)
    ?? deepDescription(it);
  const coords = pickCoords(it);

  return {
    source_url: href,
    external_id: token,
    title: clean(
      it?.title ?? it?.merchandise ?? it?.metaData?.title ?? it?.row_1
        ?? [city, neighborhood].filter(Boolean).join(" · ")
    ),
    price: toInt(priceRaw),
    rooms,
    city,
    neighborhood,
    address,
    ...(() => {
      // Batch mode: resolve house/apartment numbers up-front from the JSON,
      // falling back to the address/title free text so the table is populated
      // immediately at import time (no click-to-hydrate needed).
      const n = pickAddressNumbers(it, address);
      const t = addressNumbersFromText(
        it?.address?.street?.text, address, it?.row_2, it?.title, it?.merchandise, it?.metaData?.title,
      );
      return {
        house_number: n.house_number ?? t.house_number,
        apartment_number: n.apartment_number ?? t.apartment_number,
      };
    })(),
    sqm,
    floor,
    photos,
    deal_type: dealType,
    owner_name: clean(it?.customer?.name ?? it?.merchant_name ?? null),
    owner_phone: clean(it?.customer?.phone ?? null),
    publisher: extractYad2Publisher(it, href),
    description: longDesc ?? shortDesc,
    short_description: shortDesc,
    long_description: longDesc,
    available_from: pickAvailableFrom(it),
    attributes: pickAttributes(it),
    latitude: coords.lat,
    longitude: coords.lng,
    furniture_details: pickFurniture(it),
    additional_details: pickAdditionalDetails(it),
    price_history: pickPriceHistory(it),
    ...pickListingDates(it),
  };
}

function looksLikeYad2Ad(x: any): boolean {
  if (!x || typeof x !== "object") return false;
  const hasToken = !!(x.token || x.orderId || x.order_id || x.adNumber || x.id || x.ad_id);
  const hasAdShape =
    x.price != null ||
    x.priceInShekels != null ||
    x.metaData != null ||
    x.additionalDetails != null ||
    x.address != null ||
    x.customer != null ||
    x.merchandise != null ||
    x.title != null ||
    x.subcategory != null ||
    x.category_id != null;
  return hasToken && hasAdShape;
}

function extractFeedItems(payload: any): any[] {
  if (!payload || typeof payload !== "object") return [];
  // Yad2 gateway ships several shapes across endpoints. Current live ones:
  //   { data: { private: [...], agency: [...], platinum: [...], commercial: [...], projects: [...], yad1: [...], king: [...] } }
  //   { data: { feed: { feed_items: [...] } } }
  //   { data: { markers: [...] } }
  //   { feed_items: [...] } / { items: [...] } / { data: [...] } (legacy)
  const candidates: any[] = [];
  const push = (v: any) => { if (Array.isArray(v) && v.length) candidates.push(v); };
  const d = payload?.data ?? payload;
  push(d?.feed?.feed_items);
  push(payload?.feed?.feed_items);
  push(d?.markers);
  push(d?.items);
  push(payload?.items);
  push(payload?.feed_items);
  // New "buckets" shape — merge them all so paid + private + agency all count.
  const bucketKeys = ["private", "agency", "platinum", "commercial", "projects", "yad1", "king", "results"];
  const merged: any[] = [];
  for (const k of bucketKeys) if (Array.isArray(d?.[k])) merged.push(...d[k].map((item: any) => ({ ...item, ...(['private', 'agency'].includes(k) ? { _source_bucket: k } : {}) })));
  if (merged.length) candidates.push(merged);
  // Bare arrays as last resort.
  if (Array.isArray(d)) candidates.push(d);
  if (Array.isArray(payload)) candidates.push(payload);

  for (const arr of candidates) {
    const filtered = arr.filter(looksLikeYad2Ad);
    if (filtered.length) return filtered;
  }
  // Recursive fallback: crawl the whole payload for ad-shaped objects.
  // Guards against any future rename in Yad2's response tree.
  const seen = new Set<any>();
  const found: any[] = [];
  const walk = (node: any, depth: number) => {
    if (!node || depth > 6 || typeof node !== "object" || seen.has(node)) return;
    seen.add(node);
    if (looksLikeYad2Ad(node)) { found.push(node); return; }
    if (Array.isArray(node)) { for (const v of node) walk(v, depth + 1); return; }
    for (const v of Object.values(node)) walk(v, depth + 1);
  };
  walk(payload, 0);
  return found;
}

function parseSearchJson(body: string, srcUrl: string, limit: number): Scraped[] {
  const dealType = detectDealType(srcUrl);
  let payload: any;
  try { payload = JSON.parse(body); } catch (e) {
    console.warn(`[yad2-unlocker] parseSearchJson: non-JSON body (${body.length} bytes) preview=${JSON.stringify(body.slice(0, 200))}`);
    return [];
  }
  const items = extractFeedItems(payload);
  console.log(`[yad2-unlocker] parseSearchJson: extracted ${items.length} candidate item(s) from payload keys=${
    payload && typeof payload === "object" ? Object.keys(payload).slice(0, 10).join(",") : typeof payload
  }`);
  const out: Scraped[] = [];
  const seen = new Set<string>();
  for (const it of items) {
    if (out.length >= limit) break;
    const row = feedItemToScraped(it, dealType);
    if (!row) continue;
    if (seen.has(row.source_url)) continue;
    seen.add(row.source_url);
    out.push(row);
  }
  if (items.length && !out.length) {
    console.warn(`[yad2-unlocker] parseSearchJson: ${items.length} candidate(s) matched but none produced a valid Scraped row — first keys=${
      Object.keys(items[0] ?? {}).slice(0, 20).join(",")
    }`);
  }
  return out;
}

function parseItemJson(body: string, srcUrl: string): Scraped | null {
  let payload: any;
  try { payload = JSON.parse(body); } catch { return null; }
  const ad = payload?.data ?? payload?.ad ?? payload;
  if (!ad || typeof ad !== "object") return null;
  const dealType = detectItemDealType(body, srcUrl, ad);
  const base = feedItemToScraped(ad, dealType);
  if (!base) return null;
  // Item endpoint carries richer contact info
  base.owner_phone = clean(ad?.customer?.phone ?? ad?.phone_number ?? ad?.merchant_phone ?? base.owner_phone);
  base.owner_name = clean(ad?.customer?.name ?? ad?.merchant_name ?? ad?.contact_name ?? base.owner_name);
  base.long_description = clean(ad?.description ?? ad?.info_text ?? null)
    ?? deepDescription(payload) ?? base.long_description;
  base.short_description = clean(ad?.info_text ?? ad?.subtitle ?? base.short_description);
  base.available_from = pickAvailableFrom(ad) ?? base.available_from ?? null;
  base.attributes = { ...(base.attributes ?? {}), ...pickAttributes(ad) };
  base.photos = pickAllPhotos(base.photos, ad?.images, ad?.metaData?.images, ad?.gallery);
  base.publisher = { ...base.publisher, ...extractYad2Publisher(ad, srcUrl) };
  base.description = base.long_description ?? base.short_description ?? base.description;
  const coords = pickCoords(ad);
  base.latitude = coords.lat ?? base.latitude ?? null;
  base.longitude = coords.lng ?? base.longitude ?? null;
  base.furniture_details = { ...(base.furniture_details ?? {}), ...pickFurniture(ad) };
  base.additional_details = { ...(base.additional_details ?? {}), ...pickAdditionalDetails(ad) };
  const nums = pickAddressNumbers(ad, base.address);
  base.house_number = nums.house_number ?? base.house_number ?? null;
  base.apartment_number = nums.apartment_number ?? base.apartment_number ?? null;
  const hist = pickPriceHistory(ad);
  if (hist.length) base.price_history = hist;
  const dates = pickListingDates(ad);
  base.published_at = dates.published_at ?? base.published_at ?? null;
  base.updated_at_source = dates.updated_at_source ?? base.updated_at_source ?? null;
  return base;
}


// -------- Parsers --------

type Scraped = {
  source_url: string;
  external_id: string | null;
  title: string | null;
  price: number | null;
  rooms: number | null;
  city: string | null;
  neighborhood: string | null;
  address: string | null;
  house_number?: string | null;
  apartment_number?: string | null;
  sqm: number | null;
  floor: number | null;
  photos: string[];
  deal_type: DealType;
  owner_name: string | null;
  owner_phone: string | null;
  publisher?: Record<string, unknown>;
  description: string | null;
  short_description?: string | null;
  long_description?: string | null;
  available_from?: string | null;
  attributes?: Record<string, unknown>;
  latitude?: number | null;
  longitude?: number | null;
  furniture_details?: Record<string, unknown>;
  additional_details?: Record<string, unknown>;
  price_history?: Array<{ date: string | null; price: number | null; label?: string }>;
  published_at?: string | null;
  updated_at_source?: string | null;
};

/**
 * Parses a Yad2 search-results HTML page. Yad2 ships several JSON payloads
 * (legacy `__NEXT_DATA__`, Next 13/14 RSC chunks in `self.__next_f.push`,
 * and inline `<script type="application/json">` blobs). We collect them all
 * and walk them for feed-item-shaped objects, then fall back to DOM cards.
 */
function parseSearch(html: string, srcUrl: string, limit: number): Scraped[] {
  const $ = cheerio.load(html);
  const dealType = detectDealType(srcUrl);
  const out: Scraped[] = [];
  const seen = new Set<string>();

  const jsonBlobs: any[] = [];
  const pushJson = (raw: string | null | undefined) => {
    if (!raw) return;
    try { jsonBlobs.push(JSON.parse(raw)); } catch { /* ignore */ }
  };

  // 1) Legacy __NEXT_DATA__
  pushJson($("#__NEXT_DATA__").html());

  // 2) Any <script type="application/json"> (some Next pages embed listings this way)
  $('script[type="application/json"]').each((_, el) => pushJson($(el).html()));

  // 3) Next 13/14 RSC flight chunks: self.__next_f.push([1,"...stringified..."])
  //    The second arg often contains stringified JSON with the search results.
  $("script").each((_, el) => {
    const s = $(el).html();
    if (!s || s.indexOf("__next_f") === -1) return;
    for (const m of s.matchAll(/__next_f\.push\(\[\s*\d+\s*,\s*("(?:\\.|[^"\\])*")\s*\]\)/g)) {
      try {
        const inner = JSON.parse(m[1]);              // -> raw string
        // Flight strings are typically "N:JSON..."; strip leading token prefix
        const colonIdx = inner.indexOf(":");
        const payload = colonIdx > -1 && colonIdx < 6 ? inner.slice(colonIdx + 1) : inner;
        pushJson(payload);
      } catch { /* ignore */ }
    }
  });

  const feed: any[] = [];
  const feedSeen = new Set<string>();
  const collect = (item: any) => {
    if (!item || typeof item !== "object") return;
    const key = String(item.token ?? item.orderId ?? item.order_id ?? item.adNumber ?? item.id ?? "");
    if (!key || feedSeen.has(key)) return;
    feedSeen.add(key);
    feed.push(item);
  };
  for (const blob of jsonBlobs) walkForFeedItems(blob, collect);

  for (const it of feed) {
    if (out.length >= limit) break;
    const token = it?.token ?? it?.orderId ?? it?.order_id ?? it?.adNumber ?? it?.id ?? null;
    let href: string | null = null;
    if (typeof token === "string" && /^[a-z0-9]{4,}$/i.test(token)) {
      href = `https://www.yad2.co.il/realestate/item/${token}`;
    } else if (typeof it?.url === "string") {
      href = it.url.startsWith("http") ? it.url : `https://www.yad2.co.il${it.url}`;
    } else if (typeof it?.link === "string") {
      href = it.link.startsWith("http") ? it.link : `https://www.yad2.co.il${it.link}`;
    }
    if (!href || seen.has(href)) continue;
    seen.add(href);

    const priceRaw = it?.price ?? it?.priceInShekels ?? it?.price_value ?? it?.metaData?.price ?? null;
    const roomsRaw = it?.rooms ?? it?.Rooms_text ?? it?.additionalDetails?.roomsCount ?? it?.row_3 ?? null;
    const sqmRaw = it?.square_meters ?? it?.SquareMeter ?? it?.squareMeter ?? it?.additionalDetails?.squareMeter ?? it?.additionalDetails?.squareMeterBuild ?? null;
    const floorRaw = it?.floor ?? it?.additionalDetails?.floor ?? null;

    const city = clean(
      it?.city ?? it?.city_text ?? it?.address?.city?.text ?? it?.address?.city ?? it?.row_4 ?? null,
    );
    const neighborhood = clean(
      it?.neighborhood ?? it?.neighborhood_text ?? it?.address?.neighborhood?.text ?? it?.address?.neighborhood ?? null,
    );
    const address = clean(
      it?.street ?? it?.address?.street?.text ?? it?.address?.street ?? it?.row_2 ?? null,
    );

    let photos: string[] = [];
    const imgSrc = it?.images ?? it?.image ?? it?.metaData?.coverImage ?? null;
    if (Array.isArray(imgSrc)) {
      photos = imgSrc.map((im) => (typeof im === "string" ? im : im?.src ?? im?.url ?? "")).filter(Boolean);
    } else if (imgSrc && typeof imgSrc === "object") {
      photos = Object.values(imgSrc).map((v: any) => (typeof v === "string" ? v : v?.src ?? v?.url ?? "")).filter(Boolean);
    } else if (typeof imgSrc === "string") {
      photos = [imgSrc];
    }
    photos = photos.filter((u) => /^https?:\/\//.test(u) && !/placeholder|default|logo/i.test(u));

    out.push({
      source_url: href,
      external_id: typeof token === "string" ? token : null,
      title: clean(it?.title ?? it?.merchandise ?? it?.metaData?.title ?? it?.row_1 ?? [city, neighborhood].filter(Boolean).join(" · ")),
      price: toInt(priceRaw),
      rooms: toNum(roomsRaw),
      city,
      neighborhood,
      address,
      ...(() => {
        const n = pickAddressNumbers(it, address);
        const t = addressNumbersFromText(address, it?.row_2, it?.title, it?.merchandise);
        return {
          house_number: n.house_number ?? t.house_number,
          apartment_number: n.apartment_number ?? t.apartment_number,
        };
      })(),
      ...pickListingDates(it),
      sqm: cleanSqm(sqmRaw),
      floor: toInt(floorRaw),
      photos,
      deal_type: dealType,
      owner_name: clean(it?.merchant_name ?? it?.customer?.name ?? null),
      owner_phone: null,
      description: clean(it?.description ?? it?.additionalDetails?.description ?? null),
      attributes: pickAttributes(it),
      additional_details: pickAdditionalDetails(it),
      furniture_details: pickFurniture(it),
      publisher: extractYad2Publisher(it,href),
      available_from: pickAvailableFrom(it),
    });
  }
  if (out.length) return out;

  // DOM fallback — modern Yad2 uses feed-item cards
  const cardSel = [
    '[data-testid="feed-item"]',
    'article[class*="feed" i]',
    'div[class*="feeditem" i]',
    'a[href*="/realestate/item/"]',
  ].join(",");
  $(cardSel).each((_, el) => {
    if (out.length >= limit) return;
    const $el = $(el);
    const anchor = $el.is("a") ? $el : $el.find('a[href*="/realestate/item/"]').first();
    const rawHref = anchor.attr("href");
    if (!rawHref) return;
    const href = new URL(rawHref, "https://www.yad2.co.il").toString().split("?")[0];
    if (seen.has(href)) return;
    seen.add(href);
    const card = anchor.closest("article, li, [data-testid], div").first();
    const text = card.text();
    out.push({
      source_url: href,
      external_id: (href.match(/\/item\/([^/?#]+)/)?.[1]) ?? null,
      title: clean(card.find("h2,h3,[class*=title i]").first().text()) ?? clean(anchor.text()),
      price: toInt(text.match(/([\d,]{4,})\s*₪/)?.[1] ?? null),
      rooms: toNum(text.match(/(\d+(?:[.,]\d)?)\s*חדרים/)?.[1] ?? null),
      city: clean(card.find("[class*=city i], [data-testid*=city i]").first().text()),
      neighborhood: clean(card.find("[class*=neighborhood i]").first().text()),
      address: clean(card.find("[class*=address i], [class*=street i]").first().text()),
      sqm: cleanSqm(text.match(/(\d{2,4})\s*מ["״]?ר/)?.[1] ?? null),
      floor: toInt(text.match(/קומה\s*(\d+)/)?.[1] ?? null),
      photos: card.find("img").toArray().map((i) => $(i).attr("src") || $(i).attr("data-src") || "").filter((u) => /^https?:\/\//.test(u) && !/logo|sprite|icon|placeholder/i.test(u)),
      deal_type: dealType,
      owner_name: null,
      owner_phone: null,
      description: null,
    });
  });

  return out;
}

/**
 * Depth-first walk that yields any object shaped like a Yad2 feed item.
 * Feed items expose an id-like key (token / orderId / adNumber / id) AND
 * at least one attribute we care about (price, rooms, address, ...).
 */
function walkForFeedItems(root: any, emit: (item: any) => void) {
  const stack: any[] = [root];
  const visited = new WeakSet<object>();
  while (stack.length) {
    const node = stack.pop();
    if (!node || typeof node !== "object") continue;
    if (visited.has(node)) continue;
    visited.add(node);
    if (Array.isArray(node)) {
      for (const v of node) stack.push(v);
      continue;
    }
    const hasId = node.token != null || node.orderId != null || node.order_id != null || node.adNumber != null || (node.id != null && typeof node.id !== "object");
    const hasSignal =
      node.price != null || node.priceInShekels != null ||
      node.rooms != null || node.Rooms_text != null ||
      node.square_meters != null || node.SquareMeter != null ||
      node.merchandise != null || node.row_1 != null ||
      (node.address && typeof node.address === "object");
    if (hasId && hasSignal) emit(node);
    for (const k of Object.keys(node)) stack.push(node[k]);
  }
}

/**
 * Parses a single item HTML page.
 */
function isBlockedItemPage(html: string): boolean {
  return /<title>\s*Radware Page\s*<\/title>/i.test(html)
    || /incident-id/i.test(html)
    || /radware/i.test(html.slice(0, 20_000));
}

function parseItem(html: string, srcUrl: string): Scraped | null {
  // A Radware challenge is valid HTML but contains no listing. Returning a
  // shell row here incorrectly stopped the Scraping Browser fallback.
  if (isBlockedItemPage(html)) return null;
  const $ = cheerio.load(html);
  let dealType = detectDealType(srcUrl);
  const text = $("body").text();

  // Next.js JSON usually contains the full ad object under pageProps/RSC chunks.
  let ad: any = null;
  const jsonBlobs: any[] = [];
  const pushJson = (raw: string | null | undefined) => {
    if (!raw) return;
    try { jsonBlobs.push(JSON.parse(raw)); } catch { /* ignore */ }
  };
  const nextData = $("#__NEXT_DATA__").html();
  pushJson(nextData);
  $('script[type="application/json"]').each((_, el) => pushJson($(el).html()));
  $("script").each((_, el) => {
    const s = $(el).html();
    if (!s || s.indexOf("__next_f") === -1) return;
    for (const m of s.matchAll(/__next_f\.push\(\[\s*\d+\s*,\s*("(?:\\.|[^"\\])*")\s*\]\)/g)) {
      try {
        const inner = JSON.parse(m[1]);
        const colonIdx = inner.indexOf(":");
        const payload = colonIdx > -1 && colonIdx < 6 ? inner.slice(colonIdx + 1) : inner;
        pushJson(payload);
      } catch { /* ignore */ }
    }
  });
  if (nextData) {
    try {
      const j = JSON.parse(nextData);
      const props = j?.props?.pageProps;
      ad = props?.ad ?? props?.adDetails ?? props?.data ?? null;
      if (!ad) {
        // Walk one more layer looking for an object with a price + rooms
        (function walk(n: any) {
          if (ad || !n || typeof n !== "object") return;
          if (n && (n.price || n.priceInShekels) && (n.rooms || n.rooms_ts)) { ad = n; return; }
          for (const k of Object.keys(n)) walk(n[k]);
        })(j);
      }
    } catch { /* ignore */ }
  }
  if (!ad) {
    for (const blob of jsonBlobs) {
      (function walk(n: any, depth = 0) {
        if (ad || !n || typeof n !== "object" || depth > 8) return;
        if ((n.price || n.priceInShekels || n.metaData?.price) && (n.rooms || n.rooms_ts || n.additionalDetails || n.address)) {
          ad = n;
          return;
        }
        for (const k of Object.keys(n)) walk(n[k], depth + 1);
      })(blob);
      if (ad) break;
    }
  }

  const photos: string[] = pickAllPhotos(ad, ...jsonBlobs);
  if (!photos.length) {
    $("img").each((_, i) => {
      const u = normalizePhotoUrl($(i).attr("src") || $(i).attr("data-src") || $(i).attr("srcset") || "");
      if (u) photos.push(u);
    });
  }

  const idMatch = srcUrl.match(/\/item\/([^/?#]+)/);
  dealType = detectItemDealType(html, srcUrl, ad);
  const priceText = clean($("[data-testid=price]").first().text()) ?? (text.match(/([\d,]{4,})\s*₪/)?.[1] ?? null);
  const roomsText = ad?.rooms ?? ad?.rooms_ts ?? text.match(/(\d+(?:[.,]\d)?)\s*חדרים/)?.[1];
  const sqmText = ad?.square_meters ?? text.match(/(\d{2,4})\s*מ["״]?ר/)?.[1];
  const floorText = ad?.floor ?? text.match(/קומה\s*(\d+)/)?.[1];

  const ownerName = clean(ad?.merchant_name ?? ad?.contact_name ?? ad?.customer?.name ?? null);
  const ownerPhone = clean(ad?.phone_number ?? ad?.merchant_phone ?? null);
  const coords = pickCoords(ad ?? {});

  // JSON first, then DOM/text fallbacks for the fields Yad2 only prints in HTML.
  const addressText = clean(ad?.street ?? ad?.address?.street?.text ?? null);
  const jsonNums = pickAddressNumbers(ad ?? {}, addressText ?? clean($("h1").first().text()));
  let houseNum = jsonNums.house_number;
  let aptNum = jsonNums.apartment_number;
  if (!houseNum || !aptNum) {
    for (const blob of jsonBlobs) {
      if (houseNum && aptNum) break;
      const n = pickAddressNumbers(blob, null);
      houseNum = houseNum ?? n.house_number;
      aptNum = aptNum ?? n.apartment_number;
    }
  }
  if (!houseNum || !aptNum) {
    const domNums = addressNumbersFromHtml($, text);
    houseNum = houseNum ?? domNums.house_number;
    aptNum = aptNum ?? domNums.apartment_number;
  }
  if (!houseNum || !aptNum) {
    const txtNums = addressNumbersFromText(addressText, clean($("h1").first().text()));
    houseNum = houseNum ?? txtNums.house_number;
    aptNum = aptNum ?? txtNums.apartment_number;
  }
  // "פורסם ב 18/07/26" — original publication date printed on the ad page.
  const jsonDates = pickListingDates(ad ?? {});
  const publishedAt = jsonDates.published_at
    ?? (() => { for (const b of jsonBlobs) { const d = pickListingDates(b).published_at; if (d) return d; } return null; })()
    ?? publishedFromText(text);

  const additional = pickAdditionalDetails(ad ?? {});
  const domMoney = financialsFromHtml($, text);
  for (const [k, v] of Object.entries(domMoney)) {
    if (additional[k] == null || additional[k] === "") additional[k] = v;
  }

  const about = clean(ad?.description ?? ad?.info_text ?? null)
    ?? deepDescription(ad)
    ?? (() => { for (const b of jsonBlobs) { const d = deepDescription(b); if (d) return d; } return null; })()
    ?? descriptionFromHtml($);

  const parsed: Scraped = {
    source_url: srcUrl,
    external_id: idMatch?.[1] ?? null,
    title: clean(ad?.title ?? $("h1").first().text()),
    price: toInt(priceText),
    rooms: toNum(roomsText),
    city: clean(ad?.city ?? ad?.address?.city?.text ?? null),
    neighborhood: clean(ad?.neighborhood ?? ad?.address?.neighborhood?.text ?? null),
    address: addressText,
    house_number: houseNum,
    apartment_number: aptNum,
    sqm: cleanSqm(sqmText),
    floor: toInt(floorText),
    photos: pickAllPhotos(photos).slice(0, 40),
    deal_type: dealType,
    owner_name: ownerName,
    owner_phone: ownerPhone,
    publisher: { ...extractYad2Publisher(ad, srcUrl), ...extractYad2PublisherHtml($, srcUrl) },
    description: about,
    short_description: clean(ad?.info_text ?? ad?.subtitle ?? null),
    long_description: about,
    available_from: pickAvailableFrom(ad ?? {}),
    attributes: pickAttributes(ad ?? {}),
    latitude: coords.lat,
    longitude: coords.lng,
    furniture_details: pickFurniture(ad ?? {}),
    additional_details: additional,
    price_history: pickPriceHistory(ad ?? {}),
    published_at: publishedAt,
    updated_at_source: jsonDates.updated_at_source,
  };
  const hasListingSignal = Boolean(
    parsed.price || parsed.rooms || parsed.sqm || parsed.description ||
    parsed.address || parsed.city || parsed.photos?.length ||
    Object.keys(parsed.additional_details ?? {}).length ||
    Object.keys(parsed.attributes ?? {}).length,
  );
  return hasListingSignal ? parsed : null;

}



// Clicks Yad2's "contact by phone" button on a broker/office profile and reads the revealed tel: link.
async function revealAgencyPhone(pageUrl: string): Promise<string | null> {
  if (!BD_WS) return null;
  let browser: any = null;
  try {
    browser = await puppeteer.connect({ browserWSEndpoint: BD_WS, protocolTimeout: 60_000 });
    const page = await browser.newPage();
    await page.goto(pageUrl, { waitUntil: "domcontentloaded", timeout: 60_000 });
    const clicked = await page.evaluate(() => {
      const els = Array.from(document.querySelectorAll('button,a,[role="button"]')) as HTMLElement[];
      const el = els.find(e => /הצג(ת)?\s*(מספר|טלפון)|חייגו|התקשר|טלפון/.test(e.innerText || e.getAttribute('aria-label') || ''));
      if (!el) return false; el.click(); return true;
    });
    if (!clicked) return null;
    for (let i = 0; i < 16; i++) {
      await new Promise(r => setTimeout(r, 500));
      const raw = await page.evaluate(() => {
        const tel = (document.querySelector('a[href^="tel:"]') as HTMLAnchorElement | null)?.getAttribute('href');
        if (tel) return tel;
        const m = document.body.innerText.match(/0\d{1,2}[-\s]?\d{3}[-\s]?\d{4}/);
        return m ? m[0] : null;
      });
      const d = String(raw ?? '').replace(/\D/g, '');
      if (/^0\d{8,9}$/.test(d)) return `972${d.slice(1)}`;
      if (/^972\d{8,9}$/.test(d)) return d;
    }
    return null;
  } catch (e) { console.warn('[yad2-unlocker] phone reveal failed', e instanceof Error ? e.message : e); return null; }
  finally { try { await browser?.disconnect?.(); } catch { /* noop */ } }
}

// -------- Transport B: Bright Data Scraping Browser (WS / puppeteer) --------
//
// Used when the REST Web Unlocker zone is unavailable or misconfigured
// (x-brd-err-code=client_10090). We drive a real Chromium through Bright
// Data, land on the public Yad2 page to pick up Radware cookies, then issue
// the gw.yad2.co.il JSON calls FROM INSIDE that page. Same-origin XHR with
// genuine cookies is the highest-fidelity way to read the feed.

type BrowserHarvest = { html: string | null; feeds: Array<{ url: string; body: string }>; ai_submitted?: boolean; ai_url?: string };

async function scrapingBrowserHarvest(
  pageUrl: string,
  feedUrls: string[],
  needFeeds: (html: string) => boolean = () => true,
  aiQuery?: string,
): Promise<BrowserHarvest> {
  if (!BD_WS) throw new Error("BRIGHTDATA_WS_ENDPOINT is not configured");
  if(providerRateLimit)throw providerRateLimit;
  let browser: any = null;
  try {
    console.log("[yad2-unlocker] scraping-browser: connecting…");
    browser = await trackScraping('yad2_extraction', 'browser_session', pageUrl, () => puppeteer.connect({ browserWSEndpoint: BD_WS, protocolTimeout: hopTimeoutMs() }));
    const page = await browser.newPage();
    await page.setViewport({ width: 1440, height: 2200 });
    // NOTE: Bright Data Scraping Browser forbids overriding accept-language
    // ("Overriding accept-language headers forbidden"). Locale comes from the
    // il-geolocated exit node instead.

    console.log(`[yad2-unlocker] scraping-browser: goto ${pageUrl}`);
    const navigation = await trackScraping('yad2_extraction', 'browser_navigation', pageUrl, () => paceProvider(()=>page.goto(pageUrl, { waitUntil: "domcontentloaded", timeout: hopTimeoutMs() })), (response: any) => ({ status: response?.status?.() }));
    if(navigation?.status()===429){console.warn('[bright-data-429]',JSON.stringify({transport:'browser_api',url:pageUrl,retry_after:navigation.headers()['retry-after']??null}));providerRateLimit=new ProviderRateLimitError(retryAfterMs(navigation.headers()['retry-after']??null));throw providerRateLimit;}
    if (navigation?.status() >= 400) logProviderFailure({ operation: 'browser_navigation', url: pageUrl, status: navigation.status(), payload: await navigation.text().catch(() => ''), elapsedMs: 0 });
    if (/captcha|bot manager|access denied/i.test(await page.title())) throw new Error("Yad2 requires browser verification; manual entry remains available");
    let aiSubmitted = false;
    if (aiQuery) {
      const controlSummary = await page.evaluate(() => ({
        aiEnabled: document.documentElement.innerHTML.includes('"isAiSearchEnabled":true') ? true : document.documentElement.innerHTML.includes('"isAiSearchEnabled":false') ? false : null,
        inputs: (Array.from(document.querySelectorAll('textarea,input')) as HTMLInputElement[]).map((el) => ({ placeholder: el.placeholder, aria: el.getAttribute('aria-label'), name: el.name, id: el.id })).slice(0, 10),
      })).catch(() => ({ aiEnabled: null, inputs: [] }));
      console.log(`[yad2-unlocker] native AI controls ${JSON.stringify(controlSummary).slice(0, 5000)}`);
      const aiOpened = controlSummary.aiEnabled === false ? false : await page.evaluate(() => {
        const controls = Array.from(document.querySelectorAll('button,a,[role="button"],div,span')) as HTMLElement[];
        const trigger = controls.find((el) => el.children.length <= 2 && /חיפוש\s*AI|חדש!?\s*חיפוש|חיפוש חופשי/i.test(`${el.innerText} ${el.getAttribute('aria-label') ?? ''}`));
        const target = trigger?.closest('button,a,[role="button"]') ?? trigger;
        if (!target) return false;
        target.click();
        return true;
      }).catch(() => false);
      await new Promise((resolve) => setTimeout(resolve, 600));
      const typed = await page.evaluate((query: string) => {
        const visible = (el: HTMLElement) => el.getBoundingClientRect().width > 0 && el.getBoundingClientRect().height > 0;
        const candidates = Array.from(document.querySelectorAll('textarea,input[type="text"],input:not([type])')) as HTMLInputElement[];
        const aiLabel = (el: HTMLInputElement) => `${el.placeholder} ${el.getAttribute('aria-label') ?? ''} ${el.name} ${el.id}`;
        const input = candidates.find((el) => visible(el) && /AI|חופשי|מה לחפש|איזה נכס|תארו|תיאור החיפוש/i.test(aiLabel(el)))
          ?? (aiOpened ? candidates.find((el) => visible(el) && el.tagName === 'TEXTAREA') ?? candidates.find(visible) : undefined);
        if (!input) return false;
        const prototype = input.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
        Object.getOwnPropertyDescriptor(prototype, 'value')?.set?.call(input, query);
        input.dispatchEvent(new Event('input', { bubbles: true }));
        input.dispatchEvent(new Event('change', { bubbles: true }));
        input.focus();
        return true;
      }, aiQuery).catch(() => false);
      if (typed) {
        const navigation = page.waitForNavigation({ waitUntil: 'domcontentloaded', timeout: 12_000 }).catch(() => null);
        await page.keyboard.press('Enter');
        await navigation;
        await new Promise((resolve) => setTimeout(resolve, 1500));
        aiSubmitted = true;
      }
      console.log(`[yad2-unlocker] native AI search opened=${aiOpened} submitted=${aiSubmitted} url=${page.url()}`);
    }
    await page
      .waitForSelector('a[href*="/item/"], [data-testid="feed-item"], article', { timeout: 10_000 })
      .catch(() => {});
    // Yad2 hydrates the feed after the first paint; wait for real item anchors
    // rather than the shell, otherwise the RSC payload we parse is still empty.
    await page
      .waitForFunction(
        () => document.querySelectorAll('a[href*="/item/"]').length > 0,
        { timeout: 8_000, polling: 500 },
      )
      .catch(() => {});

    const itemAnchors: number = await page
      .evaluate(() => document.querySelectorAll('a[href*="/item/"]').length)
      .catch(() => -1);
    const pageTitle: string = await page.title().catch(() => "");

    const html: string = await page.content().catch(() => "");
    console.log(
      `[yad2-unlocker] scraping-browser: html bytes=${html.length} item_anchors=${itemAnchors} title=${JSON.stringify(pageTitle)}`,
    );

    const feeds: Array<{ url: string; body: string }> = [];
    // The rendered HTML is the reliable source; the gw.* JSON endpoints are
    // Radware-guarded and usually answer with an error page. Only spend time
    // on them when the HTML yielded nothing parseable.
    const feedTargets = needFeeds(html) ? feedUrls : [];
    if (!feedTargets.length) {
      console.log("[yad2-unlocker] scraping-browser: HTML sufficient — skipping gw feed calls");
    }
    for (const f of feedTargets) {
      try {
        if(providerRateLimit)throw providerRateLimit;
        const fetched = await trackScraping('yad2_extraction', 'browser_fetch', f, () => paceProvider(()=>page.evaluate(async (u: string) => {
          const r = await fetch(u, {
            credentials: "include",
            headers: { Accept: "application/json, text/plain, */*" },
          });
          return { status: r.status, body: await r.text() };
        }, f)), (value: any) => ({ status: value.status, bytes: new TextEncoder().encode(value.body).length }));
        if(fetched.status===429){console.warn('[bright-data-429]',JSON.stringify({transport:'browser_api_fetch',status:429}));providerRateLimit=new ProviderRateLimitError();throw providerRateLimit;}
        const body: string = fetched.body;
        console.log(
          `[yad2-unlocker] scraping-browser: in-page fetch ${f} bytes=${body?.length ?? 0} preview=${JSON.stringify((body ?? "").slice(0, 200))}`,
        );
        if (bdTrace.length < 20) {
          bdTrace.push({
            url: `[browser] ${f}`,
            bd_status: fetched.status,
            bytes: body?.length ?? 0,
            preview: (body ?? "").slice(0, 300),
            attempt: 1,
          });
        }
        if (fetched.status >= 400) logProviderFailure({ operation: 'browser_fetch', url: f, status: fetched.status, payload: body, elapsedMs: 0 });
        if (fetched.status < 400 && body && body.trim()) feeds.push({ url: f, body });
      } catch (e) {
        const msg = String((e as Error)?.message ?? e).slice(0, 300);
        console.warn(`[yad2-unlocker] scraping-browser: in-page fetch failed ${f} — ${msg}`);
        if (bdTrace.length < 20) {
          bdTrace.push({ url: `[browser] ${f}`, bd_status: 0, bytes: 0, preview: msg, attempt: 1 });
        }
      }
    }
    const finalPageUrl = page.url();
    await page.close().catch(() => {});
    if (html && bdTrace.length < 20) {
      bdTrace.push({
        url: `[browser] ${pageUrl}`,
        bd_status: 200,
        bytes: html.length,
        content_type: "text/html",
        preview: html.slice(0, 300),
        attempt: 1,
      });
    }
    return { html: html || null, feeds, ai_submitted: aiSubmitted, ai_url: aiQuery ? finalPageUrl : undefined };
  } catch (error) {
    logProviderFailure({ operation: 'browser', url: pageUrl, error, elapsedMs: 0 });
    throw error;
  } finally {
    try { await browser?.disconnect?.(); } catch { /* noop */ }
  }
}

/**
 * Field-level merge of an HTML-parsed row with the richer gw JSON row.
 * JSON wins on descriptive fields; photo arrays are unioned (order-preserving).
 */
function mergeScraped(base: Scraped, extra: Scraped | null | undefined): Scraped {
  if (!extra) return base;
  const merged: Scraped = { ...base };
  for (const [k, v] of Object.entries(extra)) {
    if (v == null) continue;
    if (k === "photos") continue;
    if (k === "publisher") { merged.publisher = { ...base.publisher, ...extra.publisher }; continue; }
    if (typeof v === "string" && !v.trim()) continue;
    if (typeof v === "object" && !Array.isArray(v) && !Object.keys(v).length) continue;
    if (Array.isArray(v) && !v.length) continue;
    (merged as Record<string, unknown>)[k] = v;
  }
  const seen = new Set<string>();
  const photos: string[] = [];
  for (const u of [...(base.photos ?? []), ...(extra.photos ?? [])]) {
    const key = String(u).split("?")[0].toLowerCase();
    if (!u || seen.has(key)) continue;
    seen.add(key);
    photos.push(u);
  }
  merged.photos = photos;
  return merged;
}

// -------- Save helpers --------


async function upsertOwnerProfile(
  admin: any,
  workspaceOwnerId: string,
  name: string | null,
  phone: string | null,
): Promise<string | null> {
  if (!name && !phone) return null;
  const fullName = name || (phone ? `בעלים ${phone.slice(-4)}` : "בעלים");
  // Try match by phone first, then by lower(name)
  if (phone) {
    const { data: byPhone } = await admin
      .from("crm_profiles").select("id").eq("workspace_owner_id", workspaceOwnerId)
      .eq("phone", phone).maybeSingle();
    if (byPhone?.id) return byPhone.id;
  }
  const { data: byName } = await admin
    .from("crm_profiles").select("id").eq("workspace_owner_id", workspaceOwnerId)
    .ilike("full_name", fullName).maybeSingle();
  if (byName?.id) return byName.id;

  const { data: created } = await admin.from("crm_profiles").insert({
    workspace_owner_id: workspaceOwnerId,
    full_name: fullName,
    phone: phone || null,
    profile_type: "Owner",
    source: "yad2_import",
    enrichment_status: "pending",
  }).select("id").maybeSingle();
  return created?.id ?? null;
}

const MEDIA_BUCKET = "post-media-cache";

async function traceGalleryPublisher(row: Scraped): Promise<void> {
  const publisher = row.publisher ?? {};
  if (publisher.office_logo_url || publisher.gallery_logo_checked || publisher.media_vision_paused_status) return;
  const apiKey = Deno.env.get("LOVABLE_API_KEY");
  const names = [publisher.office_name, publisher.broker_name, row.owner_name];
  if (!apiKey || !names.some(Boolean) || !row.photos[0]) return;
  try {
    const verdict = await classifyListingMedia(row.photos[0], names.filter(Boolean).join(" / "), apiKey);
    if (!verdict) return;
    row.publisher = { ...publisher, gallery_logo_checked: true };
    // A portrait of the original advertiser (broker or owner) is never imported into the gallery.
    if (verdict.person && !verdict.logo) { row.photos = row.photos.slice(1); return; }
    if (verdict.logo && verdict.publisher_logo && !verdict.person && matchesAdvertiser(verdict.branding_name, names)) {
      Object.assign(row.publisher, {
        office_logo_url: row.photos[0], office_logo_source_url: row.photos[0],
        office_logo_evidence: { source: "source_gallery", source_url: row.source_url, branding_name: verdict.branding_name },
      });
      row.photos = row.photos.slice(1);
    }
  } catch (error) {
    const status = (error as { status?: number }).status;
    if (status === 402 || status === 403) row.publisher = { ...publisher, media_vision_paused_status: status };
    console.warn("[yad2-unlocker] publisher image check unavailable", status ?? "stream_error");
  }
}

/**
 * Downloads every scraped photo and stores it permanently in the
 * `post-media-cache` bucket so cards never depend on Yad2's CDN.
 * Already-mirrored URLs are passed through untouched.
 */
async function mirrorPhotos(admin: any, keyPrefix: string, urls: string[]): Promise<string[]> {
  const out: string[] = [];
  for (const url of urls.slice(0, 25)) {
    if (url.includes(`/storage/v1/object/public/${MEDIA_BUCKET}/`)) { out.push(url); continue; }
    try {
      const res = await fetch(url, {
        headers: { "user-agent": "Mozilla/5.0", referer: "https://www.yad2.co.il/" },
      });
      if (!res.ok) { out.push(url); continue; }
      const ct = (res.headers.get("content-type") || "image/jpeg").split(";")[0];
      if (!ct.startsWith("image/")) { out.push(url); continue; }
      const bytes = new Uint8Array(await res.arrayBuffer());
      if (bytes.byteLength < 1024) { out.push(url); continue; }
      const ext = ct.split("/")[1]?.replace("jpeg", "jpg").replace(/[^a-z0-9]/g, "") || "jpg";
      const nameKey = url.split("?")[0].split("/").pop()?.replace(/[^\w.-]+/g, "_").slice(-48) || "img";
      const path = `yad2/${keyPrefix}/${nameKey}.${ext}`;
      const { error } = await admin.storage.from(MEDIA_BUCKET)
        .upload(path, bytes, { contentType: ct, upsert: true });
      if (error) { out.push(url); continue; }
      const { data: pub } = admin.storage.from(MEDIA_BUCKET).getPublicUrl(path);
      out.push(pub?.publicUrl || url);
    } catch (e) {
      console.warn(`[yad2-unlocker] mirror failed ${url}: ${String((e as Error)?.message ?? e)}`);
      out.push(url);
    }
  }
  return Array.from(new Set(out));
}

const brokerWorkspaces = new Map<string, boolean>();
async function isBrokerWorkspace(admin: any, ownerId: string): Promise<boolean> {
  if (!brokerWorkspaces.has(ownerId)) {
    const { data } = await admin.from("user_roles").select("role").eq("user_id", ownerId).in("role", ["agent", "managing_broker", "lead_agent", "junior_agent"]).limit(1);
    brokerWorkspaces.set(ownerId, (data ?? []).length > 0);
  }
  return brokerWorkspaces.get(ownerId)!;
}
const ADVERTISER_KEYS = ["broker_name", "office_name", "agency_name", "merchant_name", "contact_name", "owner_name", "owner_phone", "broker_avatar_url", "contact_avatar_url", "avatar_url",
  "office_logo_url", "office_logo_source_url", "office_logo_evidence", "agency_logo_url", "broker_license_number", "broker_license_evidence"];
/** A broker importing an ad keeps none of the original advertiser (name, phone, photo, logo, licence), also not inside the ad's text. */
function withoutAdvertiser(row: Scraped): Scraped {
  const names = [row.owner_name, row.publisher?.broker_name, row.publisher?.office_name, (row.publisher as any)?.contact_name]
    .map(v => String(v ?? "").trim()).filter(v => v.length > 1);
  const scrub = (text: string | null | undefined) => {
    if (!text) return text ?? null;
    let out = String(text);
    for (const name of names) out = out.split(name).join("");
    return out.replace(/(?:\+?972[-\s]?|0)(?:[23489]|5\d|7\d)[-\s]?\d{3}[-\s]?\d{4}/g, "").replace(/[ \t]{2,}/g, " ").trim();
  };
  const publisher: Record<string, unknown> = { ...(row.publisher ?? {}) };
  for (const key of ADVERTISER_KEYS) delete publisher[key];
  return { ...row, owner_name: null, owner_phone: null, publisher: publisher as Scraped["publisher"],
    description: scrub(row.description) as string, short_description: scrub(row.short_description), long_description: scrub(row.long_description) };
}

async function saveListing(admin: any, workspaceOwnerId: string, row: Scraped, retry = false, fetchedAt: string | null = new Date().toISOString()): Promise<{ id: string; updated: boolean }> {
  // The seller's free text completes the structured fields (rooms, size, floor, features).
  row = withDescriptionFacts(row);
  await traceGalleryPublisher(row);
  const brokerImport = await isBrokerWorkspace(admin, workspaceOwnerId);
  if (brokerImport) row = withoutAdvertiser(row);
  const { data: existing } = await admin
    .from("listings").select("id, slug, media_photos, source_metadata, asking_price, description, attributes").eq("workspace_owner_id", workspaceOwnerId).eq("source", "yad2").eq("external_id", row.external_id).limit(1).maybeSingle();
  const ownerId = brokerImport ? null : await upsertOwnerProfile(admin, workspaceOwnerId, row.owner_name, row.owner_phone);

  // Full gallery, never a single thumbnail: merge whatever we already stored
  // with the freshly scraped set and dedupe by URL (ignoring the CDN's
  // size/quality query string so the same photo isn't saved twice).
  const previousPhotos = Array.isArray((existing as any)?.media_photos)
    ? ((existing as any).media_photos as unknown[]).filter((u): u is string => typeof u === "string")
    : [];
  const scrapedPhotos: string[] = [];
  const seenPhotoKeys = new Set<string>();
  for (const url of [...previousPhotos, ...(row.photos ?? [])]) {
    const u = String(url ?? "").trim();
    if (!u || !/^https?:\/\//i.test(u)) continue;
    if (/placeholder|default|no[-_]?image|logo|sprite/i.test(u)) continue;
    const key = u.split("?")[0].replace(/\/+$/, "").toLowerCase();
    if (seenPhotoKeys.has(key)) continue;
    seenPhotoKeys.add(key);
    scrapedPhotos.push(u);
  }
  // Permanently mirror into Supabase storage so galleries load instantly and
  // the image counters stay accurate even if Yad2 rotates its CDN links.
  const mergedPhotos = await mirrorPhotos(
    admin,
    String(row.external_id || row.source_url.split("/").pop() || "misc"),
    scrapedPhotos,
  );


  const publisher = { ...(row.publisher ?? {}) };
  if (typeof publisher.office_logo_url === "string") {
    const mirrored = await mirrorPhotos(admin, `publisher/${row.external_id}`, [publisher.office_logo_url]);
    publisher.office_logo_url = mirrored[0] ?? publisher.office_logo_url;
  }
  const payload: Record<string, unknown> = {
    user_id: workspaceOwnerId,
    workspace_owner_id: workspaceOwnerId,
    property_title: row.title || "מודעה מיד-2",
    description: row.description || row.title || "",
    asking_price: row.price ?? 0,
    rooms: row.rooms,
    city: row.city,
    neighborhood: row.neighborhood,
    address: row.address,
    house_number: row.house_number ?? null,
    apartment_number: row.apartment_number ?? null,
    sqm: row.sqm,
    floor: row.floor,
    deal_type: row.deal_type,
    source: "yad2",
    source_url: row.source_url,
    external_id: row.external_id,
    media_photos: mergedPhotos.slice(0, 40),

    short_description: row.short_description ?? null,
    long_description: row.long_description ?? row.description ?? null,
    available_from: row.available_from ?? null,
    attributes: row.attributes ?? {},
    latitude: row.latitude ?? null,
    longitude: row.longitude ?? null,
    furniture_details: row.furniture_details ?? {},
    additional_details: row.additional_details ?? {},
    price_history: row.price_history ?? [],
    owner_id: ownerId,
    source_metadata: {
      ...publisher,
      scraper: "yad2-unlocker",
      external_id: row.external_id,
      property_type: (row.attributes?.property_type ?? row.attributes?.propertyType ?? row.attributes?.subcategory ?? null),
      media_urls: mergedPhotos.slice(0, 40),
      cached_media_urls: mergedPhotos.slice(0, 40),
      media_photos_count: mergedPhotos.length,
      owner_name: row.owner_name,
      owner_phone: row.owner_phone,
      house_number: row.house_number ?? null,
      apartment_number: row.apartment_number ?? null,
      scraped_at: fetchedAt,
      source_fetched_at: fetchedAt,
      // Original "פורסם ב-" date from Yad2 (never the import date).
      published_at: row.published_at ?? null,
      updated_at_source: row.updated_at_source ?? null,
    },
  };
  if (existing?.id) {
    // Never overwrite previously-scraped rich metadata with an empty result:
    // feed rows carry less detail than item pages.
    const updatePayload: Record<string, unknown> = { ...payload };
    // Keep the first-known publication date; a later pass must never
    // overwrite "פורסם ב-" with today's import timestamp.
    const prevMeta = (existing as any)?.source_metadata && typeof (existing as any).source_metadata === "object"
      ? (existing as any).source_metadata as Record<string, unknown>
      : {};
    updatePayload.source_metadata = {
      ...prevMeta,
      ...(payload.source_metadata as Record<string, unknown>),
      import_version: Number(prevMeta.import_version ?? 1) + 1,
      previous_version: { asking_price: existing.asking_price, description: existing.description, attributes: existing.attributes, imported_at: prevMeta.scraped_at ?? null },
      published_at: row.published_at ?? prevMeta.published_at ?? null,
      updated_at_source: row.updated_at_source ?? prevMeta.updated_at_source ?? null,
    };
    if (row.price == null) delete updatePayload.asking_price;
    if (!row.description) delete updatePayload.description;
    if (!row.attributes || !Object.keys(row.attributes).length) delete updatePayload.attributes;
    if (brokerImport) for (const key of ADVERTISER_KEYS) delete (updatePayload.source_metadata as Record<string, unknown>)[key];
    else {
      if (!row.owner_name) (updatePayload.source_metadata as Record<string, unknown>).owner_name = prevMeta.owner_name;
      if (!row.owner_phone) (updatePayload.source_metadata as Record<string, unknown>).owner_phone = prevMeta.owner_phone;
    }
    for (const key of Object.keys(updatePayload)) {
      if (updatePayload[key] == null || updatePayload[key] === "") delete updatePayload[key];
    }
    if (updatePayload.latitude == null) delete updatePayload.latitude;
    if (updatePayload.longitude == null) delete updatePayload.longitude;
    // Keep previously resolved address numbers / description when this pass
    // (a feed row) carries less detail than the item page did.
    for (const k of ["house_number", "apartment_number", "short_description", "long_description"]) {
      if (updatePayload[k] == null || updatePayload[k] === "") delete updatePayload[k];
    }
    for (const k of ["furniture_details", "additional_details"]) {
      const v = updatePayload[k] as Record<string, unknown> | undefined;
      if (!v || Object.keys(v).length === 0) delete updatePayload[k];
    }
    if (!Array.isArray(updatePayload.price_history) || (updatePayload.price_history as unknown[]).length === 0) {
      delete updatePayload.price_history;
    }
    const { error: updErr } = await admin.from("listings").update(updatePayload).eq("id", existing.id);
    // Never swallow a write failure — a silently dropped row is exactly how
    // the Yad2 feed appeared to "work" while the cache stayed empty.
    if (updErr) throw new Error(`update_failed(${existing.id}): ${updErr.message}`);
    return { id: existing.id, updated: true };
  }
  const slug = `yad2-${workspaceOwnerId.slice(0, 8)}-${row.external_id || crypto.randomUUID().slice(0, 8)}`;
  const { data: inserted, error: insErr } = await admin.from("listings")
    .insert({ ...payload, slug, is_published: false, status: "pending" }).select("id").maybeSingle();
  if (insErr?.code === "23505" && !retry) return await saveListing(admin, workspaceOwnerId, row, true, fetchedAt);
  if (insErr) throw new Error(`insert_failed(${row.source_url}): ${insErr.message}`);
  if (!inserted?.id) throw new Error(`insert_returned_no_row(${row.source_url})`);
  return { id: inserted.id, updated: false };
}

// -------- Shared market pool --------
// `market_listings` is the single, system-wide cache of Yad2 inventory. It is
// written only by the twice-daily scheduled run and read by everybody else.

async function saveMarketListing(admin: any, row: Scraped & Record<string, any>) {
  row = withDescriptionFacts(row);
  await traceGalleryPublisher(row);
  const payload: Record<string, unknown> = {
    source: "yad2",
    external_id: row.external_id ?? null,
    source_url: row.source_url,
    deal_type: row.deal_type ?? "sale",
    title: row.title ?? null,
    description: row.long_description ?? row.description ?? null,
    address: row.address ?? null,
    house_number: row.house_number != null ? String(row.house_number) : null,
    apartment_number: row.apartment_number != null ? String(row.apartment_number) : null,
    city: row.city ?? null,
    neighborhood: row.neighborhood ?? null,
    price: row.price ?? null,
    rooms: row.rooms ?? null,
    sqm: row.sqm ?? null,
    floor: row.floor ?? null,
    property_type:
      (row.attributes?.property_type ?? row.attributes?.propertyType ?? row.attributes?.subcategory ?? null) as
        | string
        | null,
    photos: Array.isArray(row.photos) ? row.photos.slice(0, 40) : [],
    attributes: { ...(row.attributes ?? {}), ...(row.available_from ? { available_from: row.available_from } : {}) },
    raw: {
      publisher: row.publisher ?? {},
      short_description: row.short_description ?? null,
      furniture_details: row.furniture_details ?? {},
      additional_details: row.additional_details ?? {},
      price_history: row.price_history ?? [],
      owner_name: row.owner_name ?? null,
      owner_phone: row.owner_phone ?? null,
      latitude: row.latitude ?? null,
      longitude: row.longitude ?? null,
      available_from: row.available_from ?? null,
    },
    published_at: row.published_at ?? null,
    updated_at_source: row.updated_at_source ?? null,
    last_seen_at: new Date().toISOString(),
  };

  const { data: existing } = await admin
    .from("market_listings")
    .select("id, raw, title, description, address, city, neighborhood, price, rooms, sqm, floor, property_type, photos, attributes, published_at, updated_at_source")
    .eq("source_url", row.source_url)
    .maybeSingle();

  if (existing?.id) {
    const oldRaw = existing.raw ?? {};
    payload.raw = { ...oldRaw, ...(payload.raw as Record<string, unknown>), publisher: { ...oldRaw.publisher, ...row.publisher } };
    const { error } = await admin.from("market_listings").update(mergeScannedMarketListing(existing,payload)).eq("id", existing.id);
    if (error) throw new Error(`pool_update_failed(${row.source_url}): ${error.message}`);
    return;
  }
  const { error } = await admin.from("market_listings").insert(payload);
  if (error) throw new Error(`pool_insert_failed(${row.source_url}): ${error.message}`);
}

/** Answers a search straight from the shared pool — zero external calls. */
async function readMarketPool(
  admin: any,
  body: any,
  limit: number,
  inputUrl: string,
): Promise<any[]> {
  let q = admin.from("market_listings").select("*").limit(Math.min(200, Math.max(1, limit)));

  const itemId = String(inputUrl.match(/\/realestate\/item\/([^/?#]+)/)?.[1] ?? "");
  if (itemId) {
    q = q.eq("external_id", itemId);
  } else {
    const city = String(body?.city ?? "").trim();
    if (city) q = q.ilike("city", `%${city}%`);
    const dealIn = String(body?.listing_type ?? body?.deal_type ?? "").toLowerCase();
    if (dealIn === "rent" || dealIn === "sale") q = q.eq("deal_type", dealIn);
    const hood = String(body?.neighborhood ?? "").trim();
    const areas = hood.split(/\s*(?:\/|,|;|\|| או )\s*/).map((v) => v.replace(/[,()*%\\:"']/g, " ").trim()).filter(Boolean);
    if (areas.length) q = q.or(areas.map((area) => `neighborhood.ilike.%${area}%`).join(","));
    const rooms = Number(body?.rooms);
    const roomsMin = Number(body?.rooms_min), roomsMax = Number(body?.rooms_max);
    if (Number.isFinite(roomsMin) && roomsMin > 0) q = q.gte("rooms", roomsMin);
    else if (Number.isFinite(rooms) && rooms > 0) q = q.gte("rooms", rooms);
    if (Number.isFinite(roomsMax) && roomsMax > 0) q = q.lte("rooms", roomsMax);
    const minP = Number(body?.min_price);
    if (Number.isFinite(minP) && minP > 0) q = q.gte("price", minP);
    const maxP = Number(body?.max_price);
    if (Number.isFinite(maxP) && maxP > 0) q = q.lte("price", maxP);
    // Strip PostgREST filter syntax so free text can never alter the filter expression.
    const text = String(body?.fallback_query ?? (body?.ai_search ? "" : body?.query ?? body?.q) ?? "").replace(/[,()*%\\:"']/g, " ").replace(/\s+/g, " ").trim().slice(0, 100);
    for (const token of text.split(" ").filter((part) => part.length >= 2).slice(0, 6)) {
      q = q.or(`title.ilike.%${token}%,address.ilike.%${token}%,neighborhood.ilike.%${token}%,description.ilike.%${token}%`);
    }
    q = q.order("published_at", { ascending: false, nullsFirst: false });
  }

  const { data, error } = await q;
  if (error) {
    console.warn(`[yad2-unlocker] pool read failed: ${error.message}`);
    return [];
  }
  return (data ?? []).map((r: any) => ({
    source_url: r.source_url,
    external_id: r.external_id,
    title: r.title,
    description: r.description,
    long_description: r.description,
    price: r.price,
    rooms: r.rooms,
    sqm: r.sqm,
    floor: r.floor,
    city: r.city,
    neighborhood: r.neighborhood,
    address: r.address,
    house_number: r.house_number,
    apartment_number: r.apartment_number,
    photos: Array.isArray(r.photos) ? r.photos : [],
    attributes: r.attributes ?? {},
    deal_type: r.deal_type,
    listing_type: r.deal_type,
    property_type: r.property_type,
    published_at: r.published_at,
    updated_at_source: r.updated_at_source,
    available_from: (r.raw ?? {}).available_from ?? (r.attributes ?? {}).available_from ?? null,
    raw: r.raw ?? {},
    price_history: (r.raw ?? {}).price_history ?? [],
    furniture_details: (r.raw ?? {}).furniture_details ?? {},
    additional_details: (r.raw ?? {}).additional_details ?? {},
    owner_name: (r.raw ?? {}).owner_name ?? null,
    owner_phone: (r.raw ?? {}).owner_phone ?? null,
    publisher: (r.raw ?? {}).publisher ?? {},
    latitude: (r.raw ?? {}).latitude ?? null,
    longitude: (r.raw ?? {}).longitude ?? null,
  }));
}

// -------- Handler --------

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  let claimedItem: string | null = null;
  let claimedToken: string | null = null;
  try {
    const auth = req.headers.get("Authorization") || "";
    if (!auth.startsWith("Bearer ")) return json({ error: "Unauthorized" }, 401);
    const token = auth.replace("Bearer ", "");
    const earlyBody = await req.json().catch(() => ({} as any));
    let userId: string | undefined;
    if (SERVICE_KEY && token === SERVICE_KEY) {
      // Internal call (scheduled background sync). The caller states which
      // workspace owner the scraped inventory belongs to.
      userId = String(earlyBody?.owner_id ?? "") || undefined;
    } else {
      const userClient = createClient(SUPABASE_URL, ANON_KEY, { global: { headers: { Authorization: auth } } });
      const { data: claims } = await userClient.auth.getClaims(token);
      userId = claims?.claims?.sub;
    }
    if (!userId) return json({ error: "Unauthorized" }, 401);


    bdTrace = [];
    providerRateLimit = null;
    // Hard wall-clock budget. The platform kills the request at 150s with an
    // IDLE_TIMEOUT 504, so we stop scraping well before that and return
    // whatever we already have.
    const startedAt = Date.now();
    let BUDGET_MS = BRIGHT_DATA_WORKER_BUDGET_MS;
    const timeLeft = () => BUDGET_MS - (Date.now() - startedAt);
    requestDeadline = startedAt + BUDGET_MS;
    let timedOut = false;
    const body = earlyBody;
    // Memory guard: each Yad2 page is multi-MB of HTML and the regex parsers
    // hold several copies at once. Keeping the per-invocation working set small
    // is what prevents WORKER_RESOURCE_LIMIT (out-of-memory) kills.
    const limit = Math.min(60, Math.max(1, Number(body?.limit) || 30));
    const previewOnly = Boolean(body?.preview_only);


    // Accept several shapes:
    //   1) { url: "https://www.yad2.co.il/..." }          — direct URL
    //   2) { query: "דירה 4 חדרים בהרצליה" }             — free text
    //   3) { city, rooms, min_price, max_price, listing_type, neighborhood, q }
    //      — structured params from propertySearch. Preferred: we translate
    //      them into a valid Yad2 www URL so both the JSON gateway and the
    //      HTML fallback receive correct filters.
    const rawUrl: string = String(body?.url ?? "").trim();
    const freeText: string = String(body?.query ?? body?.q ?? "").trim();
    const structuredText: string = String(body?.fallback_query ?? (body?.ai_search || body?.buyer_search_job_id ? "" : freeText)).trim();
    const dealTypeIn = String(body?.listing_type ?? body?.deal_type ?? "").toLowerCase();
    const dealSeg: "forsale" | "rent" = dealTypeIn === "rent" ? "rent" : "forsale";

    function buildYad2Url(): string {
      if (rawUrl && /^https?:\/\//i.test(rawUrl)) return rawUrl;
      const u = new URL(`https://www.yad2.co.il/realestate/${dealSeg}`);
      const cityRaw = clean(String(body?.city ?? ""));
      const cfg = cityRaw ? YAD2_CITY_CODES[cityRaw] : null;
      if (cfg) {
        u.searchParams.set("area", cfg.area);
        u.searchParams.set("city", cfg.city);
      } else if (cityRaw) {
        // Fall back to free-text city; Yad2 accepts a `text` param.
        u.searchParams.set("text", cityRaw);
      }
      const rooms = Number(body?.rooms);
      const roomsMin = Number(body?.rooms_min), roomsMax = Number(body?.rooms_max);
      if (Number.isFinite(roomsMin) && roomsMin > 0) {
        u.searchParams.set("rooms", `${roomsMin}-${Number.isFinite(roomsMax) && roomsMax >= roomsMin ? roomsMax : 12}`);
      } else if (Number.isFinite(rooms) && rooms > 0) {
        u.searchParams.set("rooms", `${rooms}-${rooms}`);
      }
      const sqmMin = Number(body?.sqm_min), sqmMax = Number(body?.sqm_max);
      if (Number.isFinite(sqmMin) && sqmMin > 0) u.searchParams.set("squaremeter", `${sqmMin}-${Number.isFinite(sqmMax) && sqmMax >= sqmMin ? sqmMax : -1}`);
      const minP = Number(body?.min_price);
      const maxP = Number(body?.max_price);
      if (Number.isFinite(minP) || Number.isFinite(maxP)) {
        u.searchParams.set("price", `${Number.isFinite(minP) ? minP : 0}-${Number.isFinite(maxP) ? maxP : ""}`);
      }
      // Free-text keywords (street, neighborhood, property type) go into the
      // catch-all `text` param. Yad2's matcher is strict about house numbers
      // and city names inside `text` — a query like "בר אילן 2 הרצליה"
      // returns ZERO rows even though the ad exists. So we send the street
      // name only ("בר אילן") and let the caller narrow by number locally.
      const stripForYad2Text = (s: string) =>
        s
          .replace(/\b\d+\b/g, " ")                     // house / apartment numbers
          .replace(/\d+\s*(?:חד|חדרים|מ"ר|מ״ר|מר)\b/g, " ")
          .replace(/\b(?:דירה|בית|נכס|למכירה|להשכרה|ב)\b/g, " ")
          .replace(/\s+/g, " ")
          .trim();
      const kwParts: string[] = [];
      const hood = clean(String(body?.neighborhood ?? ""));
      if (hood) kwParts.push(hood);
      if (structuredText) {
        // Drop the city name from the structured fallback text when we already filter by city code.
        const withoutCity = cfg && cityRaw ? structuredText.split(cityRaw).join(" ") : structuredText;
        const kw = stripForYad2Text(withoutCity);
        if (kw) kwParts.push(kw);
      }
      if (kwParts.length && !u.searchParams.get("text")) {
        u.searchParams.set("text", kwParts.join(" ").trim());
      }
      return u.toString();
    }

    let inputUrl = buildYad2Url();
    const parsedUrl = new URL(inputUrl);
    if (parsedUrl.protocol !== "https:" || !/(^|\.)yad2\.co\.il$/i.test(parsedUrl.hostname) || parsedUrl.username || parsedUrl.password) {
      return json({ error: "invalid_yad2_url" }, 400);
    }
    // External Railway worker already read this page; only parse and save here, never call Bright Data.
    if (typeof body?.external_html === 'string') {
      if (token !== SERVICE_KEY || body.external_html.length > 8_000_000 || !/^\/realestate\/item\/[a-zA-Z0-9]+$/.test(parsedUrl.pathname)) return json({error:'forbidden'},403);
      const admin = createClient(SUPABASE_URL, SERVICE_KEY);
      const {data:job}=await admin.from('broker_import_jobs').select('checkpoint,status,lease_token,lease_until').eq('id',body.admin_import_job_id).maybeSingle();
      if (!job || job.status !== 'running' || job.checkpoint?.execution !== 'external' || job.lease_token !== body.admin_import_lease_token || Date.parse(job.lease_until ?? '') <= Date.now() || !(job.checkpoint?.brokerResults ?? []).some((r:any)=>r.broker_id===userId)) return json({error:'forbidden'},403);
      const row = parseItem(body.external_html,inputUrl);
      if (!row) return json({error:'listing_unavailable'},422);
      const rejection = residentialImportRejection(row as any);
      if (rejection) return json({error:'non_residential_listing',reason:rejection},422);
      const {data:existing}=await admin.from('listings').select('id').eq('workspace_owner_id',userId).eq('source','yad2').eq('external_id',row.external_id).limit(1).maybeSingle();
      if (existing) return json({success:true,listing_id:existing.id,replay:true});
      const saved = await saveListing(admin,userId,row);
      return json({success:true,listing_id:saved.id});
    }
    // Short links are fetched through the same managed transport, never raw HEAD.
    if (agencyUrl(inputUrl)) {
      // Directory reads are only for the current leased Super Admin import.
      const admin = createClient(SUPABASE_URL, SERVICE_KEY, { auth: { persistSession: false } });
      if (token !== SERVICE_KEY || !previewOnly || typeof body?.admin_import_job_id !== 'string' || typeof body?.admin_import_lease_token !== 'string') return json({error:'admin_discovery_not_authorized'},403);
      const {data:job} = await admin.from('broker_import_jobs').select('created_by,status,lease_until,lease_token').eq('id',body.admin_import_job_id).maybeSingle();
      const {data:role} = job ? await admin.from('user_roles').select('user_id').eq('user_id',job.created_by).eq('role','super_admin').maybeSingle() : {data:null};
      if (!role || job?.status !== 'running' || job.lease_token !== body.admin_import_lease_token || Date.parse(job.lease_until ?? '') <= Date.now()) return json({error:'admin_discovery_not_authorized'},403);
      // Restrict only authorized admin discovery; full listing imports keep their save budget.
      requestDeadline = startedAt + IMPORT_DISCOVERY_BUDGET_MS;
      const html = await unlock(inputUrl, {maxAttempts:1});
      const $page = cheerio.load(html);
      const parsed = body?.agency_profile===true && isAgencyProfileUrl(inputUrl) ? parseAgencyProfile($page,inputUrl,Math.min(50,Math.max(1,Number(body?.max_listings)||10))) : parseAgencies($page,inputUrl);
      // Office feeds show five ads per page; read one more page when needed to reach the listing cap.
      if (body?.agency_profile===true) {
        const max=Math.min(50,Math.max(1,Number(body?.max_listings)||10));
        const first=(parsed as any).results?.[0];
        const lastPage=Math.min(Number((parsed as any).total_pages)||1,10);
        for (let page=2; first?.publisher?.broker_license_number && (first.listing_urls?.length??0)<max && page<=lastPage && Date.now()<requestDeadline-15000; page++) {
          try {
            const pageUrl=new URL(inputUrl);pageUrl.searchParams.set('page',String(page));
            const more=parseAgencyProfile(cheerio.load(await unlock(pageUrl.href,{maxAttempts:1})),inputUrl,max).results[0];
            first.listing_urls=[...new Set([...(first.listing_urls??[]),...(more?.listing_urls??[])])].slice(0,max);
          } catch (e) { console.warn('[yad2-unlocker] agency feed page skipped', page, String((e as Error)?.message ?? e).slice(0,200)); break; }
        }
      }
      // Profile pages hide the phone behind a "show phone" button: click it in the managed browser.
      if (body?.agency_profile===true) for (const r of (parsed as any).results ?? []) if (!r.owner_phone) r.owner_phone = await revealAgencyPhone(inputUrl);
      return json({success:true,...parsed,served_from:'agencies_html',records_saved:0});
    }
    if (rawUrl && !/\/realestate\/(?:item|forsale|rent|forrent)/i.test(parsedUrl.pathname)) {
      const html = await unlock(inputUrl, { maxAttempts: 1 });
      const $ = cheerio.load(html);
      const target = $('link[rel="canonical"]').attr('href') ?? $('meta[property="og:url"]').attr('content');
      if (!target) return json({ error: "unresolved_yad2_link", detail: "אפשר להדביק את קישור המודעה המלא או להמשיך ידנית." }, 422);
      const next = new URL(target, inputUrl);
      if (next.protocol !== "https:" || !/(^|\.)yad2\.co\.il$/i.test(next.hostname) || next.username || next.password) return json({ error: "invalid_yad2_redirect" }, 400);
      if (!/\/realestate\/item\//i.test(next.pathname)) return json({ error: "unresolved_yad2_link" }, 422);
      inputUrl = next.toString();
    }
    if (!rawUrl && !freeText && !body?.city && !body?.rooms && !body?.rooms_min) {
      return json({ error: "url is required" }, 400);
    }
    console.log(`[yad2-unlocker] resolved URL -> ${inputUrl}`);

    const admin = createClient(SUPABASE_URL, SERVICE_KEY, { auth: { persistSession: false } });
    const itemId = new URL(inputUrl).pathname.match(/\/realestate\/item\/(?:[a-z0-9-]+\/)?([a-z0-9_-]+)\/?$/i)?.[1]?.toLowerCase() ?? null;
    const isItemUrl = Boolean(itemId);
    if (itemId) inputUrl = `https://www.yad2.co.il/realestate/item/${itemId}`;
    let workspaceOwnerId = userId;
    if (token !== SERVICE_KEY) {
      const scoped = createClient(SUPABASE_URL, ANON_KEY, { global: { headers: { Authorization: auth } } });
      const { data: owner, error: scopeError } = await scoped.rpc("current_workspace_owner");
      if (scopeError || !owner) return json({ error: "workspace_unavailable" }, 403);
      const { data: allowed, error: accessError } = await scoped.rpc("ws_current_access", { _ws: owner });
      if (accessError || !allowed) return json({ error: "workspace_forbidden" }, 403);
      workspaceOwnerId = owner;
    }
    const residentialOnly = body?.residential_only === true;
    const cachedResponse = async (row: Scraped, servedFrom: string, fetchedAt: string | null) => {
      const rejected = residentialOnly ? residentialImportRejection(row as any) : null;
      if (rejected) return json({ error: "non_residential_listing", reason: rejected, detail: "המודעה אינה נכס מגורים למכירה או להשכרה ולכן דולגה." }, 422);
      await recordCacheHit('yad2_extraction', servedFrom, inputUrl);
      let listingId: string | null = null;
      // A cache read is not a new import: do not rewrite the workspace's edits,
      // reorder its photos, increment its version or restart the freshness clock.
      const { data: local } = await admin.from("listings").select("*")
        .eq("workspace_owner_id", workspaceOwnerId).eq("source", "yad2").eq("external_id", row.external_id).limit(1).maybeSingle();
      if (local) {
        const meta = local.source_metadata ?? {};
        const feature = (Array.isArray(local.features) ? local.features[0] : local.features) ?? {};
        row = { ...row, title: local.property_title, price: local.asking_price,
          description: local.description, long_description: local.description,
          city: local.city, address: local.address, house_number: local.house_number,
          neighborhood: local.neighborhood, rooms: local.rooms, sqm: local.sqm, floor: local.floor,
          photos: local.media_photos ?? row.photos, deal_type: feature.listing_type ?? local.deal_type ?? row.deal_type,
          attributes: { ...row.attributes, ...local.attributes, ...feature.extras, property_type: feature.property_type ?? meta.property_type ?? row.attributes?.property_type },
          owner_name: meta.owner_name ?? row.owner_name, owner_phone: meta.owner_phone ?? row.owner_phone };
        listingId = local.id;
      } else if (!previewOnly) listingId = (await saveListing(admin, workspaceOwnerId, row, false, fetchedAt)).id;
      return json({ success: true, results: [row], served_from: servedFrom, cached: true, fetched_at: fetchedAt, listing_id: listingId, records_saved: listingId ? 1 : 0, resolved_url: inputUrl });
    };
    if (itemId) {
      // Background hydration and ordinary page reads must never spend credits.
      if (body?.import_item !== true && !body?.scrape_token) {
        const { data: existing } = await admin.from("yad2_item_cache").select("payload,fetched_at").eq("item_id", itemId).maybeSingle();
        if (existing?.payload) return await cachedResponse(existing.payload, "item_cache", existing.fetched_at);
        const pooled = await readMarketPool(admin, body, 1, inputUrl);
        if (pooled[0]) return await cachedResponse(pooled[0], "pool", null);
        return json({ success: true, results: [], served_from: "pool", records_saved: 0 });
      }
      // Super admins may retry an ad any time: an earlier attempt (failed or not) never blocks them for 24 hours.
      const { data: superRole } = await admin.from("user_roles").select("user_id").eq("user_id", userId).eq("role", "super_admin").maybeSingle();
      if (superRole) {
        await admin.from("yad2_item_cache").update({ last_attempt_at: null, claim_token: null, fetched_at: null })
          .eq("item_id", itemId.toLowerCase()).or(`claim_token.is.null,last_attempt_at.lt.${new Date(Date.now() - 3 * 60_000).toISOString()}`);
      }
      const { data: claim, error: claimError } = await admin.rpc("claim_yad2_item_import", { _item: itemId, _url: inputUrl });
      if (claimError) throw new Error(`cache_claim_failed: ${claimError.message}`);
      if (claim.state === "cached") return await cachedResponse(claim.payload, "item_cache", claim.fetched_at);
      if (claim.state !== "claimed") {
        if (claim.payload) return await cachedResponse(claim.payload, "item_cache_stale", claim.fetched_at);
        const pooled = await readMarketPool(admin, {}, 1, inputUrl);
        if (pooled[0]) {
          const { data: original } = await admin.from("market_listings").select("last_seen_at").eq("source", "yad2").eq("external_id", itemId).limit(1).maybeSingle();
          await admin.from("yad2_item_cache").update({ payload: pooled[0], fetched_at: original?.last_seen_at ?? null }).eq("item_id", itemId).is("payload", null);
          return await cachedResponse(pooled[0], "pool_stale", original?.last_seen_at ?? null);
        }
        return json({ error: claim.state === "busy" ? "import_in_progress" : "daily_import_limit", detail: claim.state === "busy" ? "ייבוא המודעה כבר מתבצע. הנתונים יופיעו מיד בסיום." : "כבר נעשה ניסיון ייבוא למודעה הזאת ב-24 השעות האחרונות. אפשר להמשיך ידנית.", retry_at: claim.retry_at }, claim.state === "busy" ? 409 : 429);
      }
      claimedItem = itemId; claimedToken = claim.token;
      // A recent scheduled source record is also reusable, without scraper credits.
      const { data: poolRow } = await admin.from("market_listings").select("last_seen_at").eq("source", "yad2").eq("external_id", itemId).order("last_seen_at", { ascending: false }).limit(1).maybeSingle();
      if (poolRow?.last_seen_at && Date.parse(poolRow.last_seen_at) > Date.now() - 86400000) {
        const pooled = await readMarketPool(admin, {}, 1, inputUrl);
        if (pooled[0]) {
          const row = pooled[0]; row.photos = await mirrorPhotos(admin, itemId, row.photos ?? []);
          const { error } = await admin.from("yad2_item_cache").update({ payload: row, fetched_at: poolRow.last_seen_at, claim_token: null }).eq("item_id", itemId).eq("claim_token", claimedToken);
          if (error) throw new Error(error.message);
          return await cachedResponse(row, "pool", poolRow.last_seen_at);
        }
      }
    }

    // ------------------------------------------------------------------
    // Search feeds retain twice-daily slots. Explicit item imports above
    // require a daily atomic item claim; page hydration never spends credits.
    // ------------------------------------------------------------------
    const scrapeToken = typeof body?.scrape_token === "string" ? body.scrape_token : null;
    const sinceIso = typeof body?.since === "string" && body.since ? body.since : null;
    let poolMode = false;
    let adminDiscovery = false;
    if (token === SERVICE_KEY && typeof body?.admin_import_job_id === 'string') {
      const { data: job } = await admin.from('broker_import_jobs').select('created_by,status,lease_until').eq('id', body.admin_import_job_id).maybeSingle();
      const { data: role } = job ? await admin.from('user_roles').select('user_id').eq('user_id', job.created_by).eq('role', 'super_admin').maybeSingle() : { data: null };
      adminDiscovery = !!role && job?.status === 'running' && Date.parse(job.lease_until ?? '') > Date.now() && previewOnly;
      if (!adminDiscovery) return json({ error: 'admin_discovery_not_authorized' }, 403);
    }
    if (previewOnly && body?.amenities && !isItemUrl) {
      BUDGET_MS = BUYER_FEED_BUDGET_MS;
      requestDeadline = startedAt + BUDGET_MS;
    }
    // Buyer matching: a live, bounded search for a claimed buyer job only.
    let buyerLive = false;
    if (token === SERVICE_KEY && typeof body?.buyer_search_job_id === 'string') {
      const { data: bjob } = await admin.from('buyer_search_jobs').select('status,lease_until').eq('id', body.buyer_search_job_id).eq('workspace_owner_id',userId).maybeSingle();
      buyerLive = bjob?.status === 'searching' && Date.parse(bjob.lease_until ?? '') > Date.now() && !isItemUrl;
      if (!buyerLive) return json({ error: 'buyer_search_not_authorized' }, 403);
      BUDGET_MS = BUYER_FEED_BUDGET_MS;
      requestDeadline = startedAt + BUDGET_MS;
    }
    if (scrapeToken) {
      const { data: run } = await admin
        .from("market_scrape_runs")
        .select("id, status, finished_at")
        .eq("token", scrapeToken)
        .maybeSingle();
      poolMode = Boolean(run?.id) && run?.status === "running";
      if (!poolMode) console.warn("[yad2-unlocker] scrape_token rejected — serving from pool");
    }
    const nativeAiSearch = !isItemUrl && Boolean(freeText) && (buyerLive || (previewOnly && body?.ai_search === true));
    if (!poolMode && !isItemUrl && !adminDiscovery && !buyerLive && !nativeAiSearch) {
      const pooled = await readMarketPool(admin, body, limit, inputUrl);
      await recordCacheHit('yad2_search', 'pool', inputUrl);
      console.log(`[yad2-unlocker] pool mode → ${pooled.length} row(s), no external call`);
      return json({
        success: true,
        source: "yad2",
        connected: true,
        served_from: "pool",
        rate_limited: true,
        detail: "נתוני יד-2 מתעדכנים פעמיים ביום (08:00 ו-18:00) ומוצגים מהמאגר המשותף.",
        records_scraped: pooled.length,
        records_saved: 0,
        results: pooled,
        mode: isItemUrl ? "item" : "search",
        resolved_url: inputUrl,
      });
    }


    let rows: Scraped[] = [];
    let mode: "json" | "html" | "browser" = "json";
    let jsonSource: string | null = null;
    // Per-endpoint diagnostics so callers (and Supabase logs) can see
    // exactly which direct-Yad2 hop returned data vs. was blocked.
    const diagnostics: Array<{ endpoint: string; kind: "json" | "html" | "item"; status: "ok" | "empty" | "error"; count?: number; error?: string }> = [];

    // One full three-tier scrape of a single Yad2 results page.
    async function scrapeOnce(pageUrl: string): Promise<Scraped[]> {
      let out: Scraped[] = [];

      // --- Primary: public HTML via managed Web Unlocker ---
      if (!out.length) {
        mode = "html";
        console.log(`[yad2-unlocker] Web Unlocker HTML: ${pageUrl}`);
        try {
          const html = await unlock(pageUrl, { maxAttempts: previewOnly || buyerLive ? 1 : 2 });
          const item = isItemUrl ? parseItem(html, pageUrl) : null;
          out = isItemUrl ? (item ? [item] : []) : parseSearch(html, pageUrl, limit);
          diagnostics.push({ endpoint: pageUrl, kind: "html", status: out.length ? "ok" : "empty", count: out.length });
        } catch (e: any) {
          const err = String(e?.message ?? e).slice(0, 400);
          console.warn(`[yad2-unlocker] HTML unlocker failed: ${err}`);
          diagnostics.push({ endpoint: pageUrl, kind: "html", status: "error", error: err });
        }
      }

      // --- Structured fallback: JSON gateway through managed Web Unlocker ---
      if (!out.length) try {
        if (isItemUrl) {
          const gwItem = toGatewayItemUrl(pageUrl);
          if (gwItem) {
            console.log(`[yad2-unlocker] JSON item ${gwItem}`);
            try {
              const raw = await unlock(gwItem, { accept: "application/json" });
              const row = parseItemJson(raw, pageUrl);
              if (row) { out = [row]; jsonSource = gwItem; diagnostics.push({ endpoint: gwItem, kind: "item", status: "ok", count: 1 }); }
              else diagnostics.push({ endpoint: gwItem, kind: "item", status: "empty" });
            } catch (e: any) {
              diagnostics.push({ endpoint: gwItem, kind: "item", status: "error", error: String(e?.message ?? e).slice(0, 400) });
            }
          }
        } else {
          const candidates = toGatewayFeedUrls(pageUrl);
          for (const gw of candidates) {
            try {
              console.log(`[yad2-unlocker] JSON search ${gw}`);
              const raw = await unlock(gw, { accept: "application/json", maxAttempts: previewOnly || buyerLive ? 1 : 2 });
              const parsed = parseSearchJson(raw, pageUrl, limit);
              if (parsed.length) {
                out = parsed; jsonSource = gw; mode = "json";
                diagnostics.push({ endpoint: gw, kind: "json", status: "ok", count: parsed.length });
                break;
              }
              console.warn(`[yad2-unlocker] JSON endpoint returned 0 items: ${gw}`);
              diagnostics.push({ endpoint: gw, kind: "json", status: "empty" });
            } catch (e: any) {
              const err = String(e?.message ?? e).slice(0, 400);
              console.warn(`[yad2-unlocker] JSON endpoint failed: ${gw} — ${err}`);
              diagnostics.push({ endpoint: gw, kind: "json", status: "error", error: err });
            }
          }
        }
      } catch (e: any) {
        console.warn(`[yad2-unlocker] JSON gateway threw: ${String(e?.message ?? e).slice(0, 200)}`);
      }

      // --- Fallback C: Bright Data Scraping Browser (real Chromium over WS) ----
      if (!out.length && BD_WS && timeLeft() < 50_000) {
        timedOut = true;
        diagnostics.push({ endpoint: `[browser] ${pageUrl}`, kind: "html", status: "error", error: "skipped: not enough time left" });
      } else if (!out.length && BD_WS) {
        mode = "browser";
        try {
          const feedUrls = isItemUrl
            ? [toGatewayItemUrl(pageUrl)].filter(Boolean) as string[]
            : toGatewayFeedUrls(pageUrl);
          // For a single item we ALWAYS want the gw JSON: it is the only source
          // of `על הנכס` / `פרטים נוספים` / coordinates / price history. The HTML
          // alone yields a thin row (title = neighbourhood, no description).
          const harvest = await withDeadline(scrapingBrowserHarvest(pageUrl, feedUrls, (html) => {
            if (isItemUrl) return true;
            try {
              const probe = parseSearch(html, pageUrl, limit);
              console.log(`[yad2-unlocker] scraping-browser: HTML parse yielded ${probe.length} row(s)`);
              return probe.length === 0;
            } catch (e) {
              console.warn(`[yad2-unlocker] scraping-browser: HTML parse threw ${String((e as Error)?.message ?? e)}`);
              return true;
            }
          }), hopTimeoutMs(), "scraping browser");

          if (harvest.html) {
            const parsed = isItemUrl
              ? ([parseItem(harvest.html, pageUrl)].filter(Boolean) as Scraped[])
              : parseSearch(harvest.html, pageUrl, limit);
            // Release the multi-MB document as soon as it is parsed.
            harvest.html = null;
            if (parsed.length) {
              out = parsed;
              diagnostics.push({ endpoint: `[browser] ${pageUrl}`, kind: "html", status: "ok", count: parsed.length });
            }
          }

          // Merge (item) or fall back (search) using the harvested JSON feeds.
          while (harvest.feeds.length) {
            const f = harvest.feeds.shift();
            if (!f) break;
            const parsed = isItemUrl
              ? ([parseItemJson(f.body, pageUrl)].filter(Boolean) as Scraped[])
              : parseSearchJson(f.body, pageUrl, limit);
            if (!parsed.length) {
              diagnostics.push({ endpoint: `[browser] ${f.url}`, kind: "json", status: "empty" });
              continue;
            }
            if (isItemUrl && out.length) {
              out = [mergeScraped(out[0], parsed[0])];
              jsonSource = f.url;
              diagnostics.push({ endpoint: `[browser] ${f.url}`, kind: "json", status: "ok", count: 1 });
              break;
            }
            if (!out.length) {
              out = parsed;
              jsonSource = f.url;
              diagnostics.push({ endpoint: `[browser] ${f.url}`, kind: "json", status: "ok", count: parsed.length });
              break;
            }
          }

          if (!out.length) {
            diagnostics.push({ endpoint: `[browser] ${pageUrl}`, kind: "html", status: "empty", count: 0 });
          }

        } catch (e: any) {
          const err = String(e?.message ?? e).slice(0, 400);
          console.warn(`[yad2-unlocker] scraping-browser failed: ${err}`);
          diagnostics.push({ endpoint: "[browser]", kind: "html", status: "error", error: err });
        }
      }

      return out;
    }

    // Pagination — Yad2 serves ~30-40 items per page. Walk pages until the
    // requested `limit` is met, a page comes back empty, or `pages` is hit.
    const startPage = Math.max(1, Number(body?.page) || 1);
    const maxPages = isItemUrl || previewOnly
      ? 1
      : Math.min(2, Math.max(1, Number(body?.pages) || Math.ceil(limit / 30)));
    const seenKeys = new Set<string>();
    let pagesScanned = 0;
    let aiSubmitted = false;
    let aiResultCount = 0;
    if (nativeAiSearch && BD_WS && timeLeft() >= 50_000) {
      const aiUrl = `https://www.yad2.co.il/realestate/${dealSeg}`;
      try {
        const harvest = await withDeadline(scrapingBrowserHarvest(aiUrl, [], () => false, freeText), hopTimeoutMs(), 'Yad2 native AI search');
        aiSubmitted = harvest.ai_submitted === true;
        const aiRows = aiSubmitted && harvest.html ? parseSearch(harvest.html, harvest.ai_url ?? aiUrl, limit) : [];
        aiResultCount = aiRows.length;
        diagnostics.push({ endpoint: `[browser-ai] ${harvest.ai_url ?? aiUrl}`, kind: 'html', status: aiRows.length ? 'ok' : 'empty', count: aiRows.length, ...(aiSubmitted ? {} : { error: 'AI search controls were not found' }) });
        if (aiRows.length) {
          rows = aiRows;
          mode = 'browser';
          pagesScanned = 1;
        }
      } catch (error) {
        diagnostics.push({ endpoint: `[browser-ai] ${aiUrl}`, kind: 'html', status: 'error', error: String((error as Error)?.message ?? error).slice(0, 400) });
      }
    }

    if (!rows.length) for (let p = startPage; p < startPage + maxPages; p++) {
      // Leave room for enrichment + saving.
      if (timeLeft() < 35_000) { timedOut = true; break; }
      let pageUrl = inputUrl;

      if (!isItemUrl && p > 1) {
        const u = new URL(inputUrl);
        u.searchParams.set("page", String(p));
        pageUrl = u.toString();
      }
      pagesScanned++;
      const pageRows = await scrapeOnce(pageUrl);
      if (!pageRows.length) break;
      let added = 0;
      for (const r of pageRows) {
        const key = String(r.external_id || r.source_url || "");
        if (!key || seenKeys.has(key)) continue;
        seenKeys.add(key);
        rows.push(r);
        added++;
      }
      // A page that adds nothing new means Yad2 is repeating the first page.
      if (added === 0) break;
      if (rows.length >= limit) break;
    }
    rows = rows.slice(0, limit);


    // Nothing worked at all — surface the real cause. These are soft failures
    // (HTTP 200 with results: []) so the Properties page can keep rendering the
    // other sources instead of throwing a FunctionsHttpError.
    const currentRateLimit=()=>providerRateLimit;
    const earlyRateLimit=currentRateLimit();
    if(earlyRateLimit) return json({error:'brightdata_rate_limited',retry_after_ms:earlyRateLimit.retryAfterMs,results:[],bd_trace:bdTrace},429);
    if (!rows.length) {
      const hardErrors = diagnostics.filter((d) => d.status === "error");
      const allErrText = hardErrors.map((d) => d.error ?? "").join(" | ");
      // Bright Data account-level failure (suspended / unpaid billing).
      if (/client_10020|Account is suspended|billing/i.test(allErrText)) {
        return json({
          source: "yad2",
          connected: false,
          error: "brightdata_account_suspended",
          detail:
            "חשבון Bright Data מושהה — יש להסדיר את החיוב בלוח הבקרה של Bright Data כדי לחדש את שאיבת הנתונים מיד2. שאר מקורות החיפוש ממשיכים לפעול.",
          results: [],
          diagnostics,
          bd_trace: bdTrace,
          resolved_url: inputUrl,
        });
      }
      const zoneFault = hardErrors.find((d) => /brightdata_zone_mode|client_10090/i.test(d.error ?? ""));
      if (zoneFault) {
        return json({
          source: "yad2",
          connected: false,
          error: "brightdata_zone_misconfigured",
          detail:
            'The Bright Data zone "' + BD_ZONE +
            '" is a Scraping Browser zone, but the REST Web Unlocker API was called against it. ' +
            "Create a Web Unlocker zone and set BRIGHTDATA_ZONE to its name, or ensure BRIGHTDATA_WS_ENDPOINT is valid so the browser transport can be used.",
          results: [],
          diagnostics,
          bd_trace: bdTrace,
          resolved_url: inputUrl,
        });
      }
      if (hardErrors.length) {
        return json({
          source: "yad2",
          connected: false,
          error: "yad2_fetch_failed",
          detail: hardErrors.map((d) => `${d.endpoint}: ${d.error}`).join(" | ").slice(0, 1200),
          results: [],
          diagnostics,
          bd_trace: bdTrace,
          resolved_url: inputUrl,
        });
      }
    }


    // Yad2 interleaves sponsored "projects" from unrelated cities into every
    // feed. When the caller asked for a specific city, drop rows that clearly
    // belong somewhere else so the cache stays trustworthy. Rows with an
    // unknown city are kept — we only discard positive mismatches.
    const requestedCity = clean(String(body?.city ?? ""));
    if (requestedCity && !isItemUrl) {
      const before = rows.length;
      const norm = (v: string) => v.replace(/["'׳״]/g, "").replace(/\s+/g, " ").trim();
      const want = norm(requestedCity);
      rows = rows.filter((r) => {
        if (!r.city) return true;
        const got = norm(r.city);
        return got === want || got.includes(want) || want.includes(got);
      });
      if (rows.length !== before) {
        console.log(
          `[yad2-unlocker] city filter "${requestedCity}": dropped ${before - rows.length} off-city sponsored row(s)`,
        );
      }
    }

    // --- INCREMENTAL: on a scheduled run the caller passes the newest
    // publication date it already holds. Ads at or before that date, and ads
    // already present in the shared pool, are dropped BEFORE the expensive
    // gallery/detail enrichment so Bright Data credits are only spent on
    // genuinely new inventory.
    let skippedNotNew = 0;
    if (poolMode && !isItemUrl && rows.length) {
      const before = rows.length;
      const sinceMs = sinceIso ? new Date(sinceIso).getTime() : NaN;
      if (Number.isFinite(sinceMs)) {
        rows = rows.filter((r) => {
          if (!r.published_at) return true;
          return new Date(r.published_at).getTime() > sinceMs;
        });
      }
      const ids = rows.map((r) => r.external_id).filter((v): v is string => Boolean(v));
      if (ids.length) {
        const { data: known } = await admin
          .from("market_listings")
          .select("external_id")
          .eq("source", "yad2")
          .in("external_id", ids);
        const knownIds = new Set((known ?? []).map((k: any) => String(k.external_id)));
        if (knownIds.size) rows = rows.filter((r) => !r.external_id || !knownIds.has(r.external_id));
      }
      skippedNotNew = before - rows.length;
      if (skippedNotNew) {
        console.log(`[yad2-unlocker] incremental: skipped ${skippedNotNew} already-known row(s)`);
      }
    }

    console.log(`[yad2-unlocker] parsed ${rows.length} row(s) via ${mode}`);

    // Buyer criteria require real item facts, not a full gallery enrichment.
    // Bound the detail work and preserve the cover images already discovered.
    if (buyerLive || (previewOnly && body?.amenities)) {
      const candidates = buyerFactEnrichmentCandidates(rows,body);
      for (let i = 0; i < candidates.length; i += 2) {
        if (timeLeft() < 25_000) { timedOut = true; break; }
        await Promise.all(candidates.slice(i,i+2).map(async row => {
          if (!row.external_id) return;
          try {
            const raw = await unlock(`https://gw.yad2.co.il/realestate-feed/item/${row.external_id}`, {accept:'application/json',maxAttempts:1});
            const full = parseItemJson(raw,row.source_url);
            if (!full || full.external_id !== row.external_id) return;
            row.sqm = full.sqm ?? row.sqm;
            row.description = full.description || row.description;
            row.long_description = full.long_description || row.long_description;
            row.attributes = {...row.attributes,...full.attributes};
            row.additional_details = {...row.additional_details,...full.additional_details};
            row.available_from = full.available_from ?? row.available_from;
          } catch { timedOut = true; }
        }));
        if (currentRateLimit()) break;
      }
    }

    // --- Gallery enrichment: feed rows only carry the cover thumbnail. Pull
    // the full image array from the item endpoint for rows that look thin.
    if (shouldEnrichSearchGallery(previewOnly,buyerLive)) {
      const thin = rows.filter((r) => (r.photos?.length ?? 0) < 3 && r.external_id).slice(0, 8);
      const enrichOne = async (r: typeof thin[number]) => {
        const gwItem = `https://gw.yad2.co.il/realestate-feed/item/${r.external_id}`;
        try {
          const raw = await unlock(gwItem, { accept: "application/json", maxAttempts: 1 });
          const full = parseItemJson(raw, r.source_url);
          if (full) {
            r.photos = pickAllPhotos(full.photos, r.photos);
            r.publisher = { ...r.publisher, ...full.publisher };
            r.long_description = full.long_description ?? r.long_description ?? null;
            r.description = r.description || full.description || null;
            r.furniture_details = { ...(r.furniture_details ?? {}), ...(full.furniture_details ?? {}) };
            r.additional_details = { ...(r.additional_details ?? {}), ...(full.additional_details ?? {}) };
            r.attributes = { ...(r.attributes ?? {}), ...(full.attributes ?? {}) };
            if (full.price_history?.length) r.price_history = full.price_history;
            r.latitude = r.latitude ?? full.latitude ?? null;
            r.longitude = r.longitude ?? full.longitude ?? null;
          }
        } catch (e) {
          console.warn(`[yad2-unlocker] gallery enrich failed ${gwItem}: ${String((e as Error)?.message ?? e)}`);
        }
      };
      // Enrich one listing at a time, and bail out once the budget is thin so
      // the save step still gets to run before the platform's 150s cut-off.
      for (let i = 0; i < thin.length; i++) {
        if (timeLeft() < 25_000) { timedOut = true; break; }
        await enrichOne(thin[i]);
        if(currentRateLimit())break;
      }
    }

    const enrichmentRateLimit=currentRateLimit();
    if(enrichmentRateLimit) return json({error:'brightdata_rate_limited',retry_after_ms:enrichmentRateLimit.retryAfterMs,results:[],bd_trace:bdTrace},429);
    if (itemId && claimedToken) {
      rows = rows.filter((r) => String(r.external_id ?? "").toLowerCase() === itemId);
      if (!rows.length) throw new Error("לא ניתן לחלץ את המודעה המדויקת מהקישור. אפשר להמשיך ידנית.");
      await traceGalleryPublisher(rows[0]);
      rows[0].photos = await mirrorPhotos(admin, itemId, rows[0].photos ?? []);
      const { error } = await admin.from("yad2_item_cache").update({ payload: rows[0], fetched_at: new Date().toISOString(), claim_token: null }).eq("item_id", itemId).eq("claim_token", claimedToken);
      if (error) throw new Error(`cache_save_failed: ${error.message}`);
    }
    if (residentialOnly && itemId && rows[0]) {
      const rejected = residentialImportRejection(rows[0] as any);
      if (rejected) return json({ error: "non_residential_listing", reason: rejected, detail: "המודעה אינה נכס מגורים למכירה או להשכרה ולכן דולגה." }, 422);
    }
    // Every scanned Yad2 row joins the shared pool, whatever the purpose.
    // saveMarketListing dedupes by source URL and refreshes data/last_seen_at.
    let poolSaved = 0;
    if (!poolMode) {
      for (let i = 0; i < rows.length; i += 3) {
        if (timeLeft() < 8_000) { timedOut = true; break; }
        await Promise.all(rows.slice(i, i + 3).map(async (r) => {
          if (!r?.source_url) return;
          try { await saveMarketListing(admin, r as any); poolSaved++; }
          catch (e: any) { console.error(`[yad2-unlocker] pool save failed ${r.source_url}: ${String(e?.message ?? e)}`); }
        }));
      }
    }
    let saved = 0;
    let listingId: string | null = null;
    const saveErrors: any[] = [];
    if (!previewOnly && !buyerLive) {
      const saveOne = async (r: typeof rows[number]) => {
        try {
          // Scheduled runs write to the CENTRAL pool; `share_market_listings`
          // then distributes the rows to every workspace in the same city.
          if (poolMode) await saveMarketListing(admin, r);
          else listingId = (await saveListing(admin, workspaceOwnerId, r)).id;
          saved++;
        } catch (e: any) {
          const msg = String(e?.message ?? e);
          console.error(`[yad2-unlocker] save failed ${r.source_url}: ${msg}`);
          saveErrors.push({ url: r.source_url, error: msg });
        }
      };
      for (let i = 0; i < rows.length; i += 3) {
        if (timeLeft() < 5_000) { timedOut = true; break; }
        await Promise.all(rows.slice(i, i + 3).map(saveOne));
      }
      console.log(`[yad2-unlocker] saved ${saved}/${rows.length} row(s) (pool=${poolMode}), ${saveErrors.length} error(s)`);
    } else {
      console.log(`[yad2-unlocker] preview_only=true — skipping DB save for ${rows.length} row(s)`);
    }


    return json({
      success: true,
      partial: timedOut,
      elapsed_ms: Date.now() - startedAt,

      urls_scanned: pagesScanned,
      pages_scanned: pagesScanned,

      records_scraped: rows.length,
      records_saved: saved,
      pool_saved: poolMode ? saved : poolSaved,
      listing_id: listingId,
      cached: false,
      results: rows,
      save_errors: saveErrors,
      served_from: poolMode ? "brightdata_scheduled" : "brightdata",
      newest_published_at: rows.reduce<string | null>((acc, r) => {
        const p = r.published_at ?? null;
        if (!p) return acc;
        return !acc || new Date(p).getTime() > new Date(acc).getTime() ? p : acc;
      }, null),
      skipped_not_new: skippedNotNew,
      mode: isItemUrl ? "item" : "search",
      transport: mode,
      ai_search: nativeAiSearch ? { attempted: true, submitted: aiSubmitted, result_count: aiResultCount, fallback_used: !aiResultCount } : undefined,
      json_source: jsonSource,
      diagnostics,
      bd_trace: bdTrace,
      resolved_url: inputUrl,
    });
  } catch (e: any) {
    if (claimedItem && claimedToken) {
      const admin = createClient(SUPABASE_URL, SERVICE_KEY);
      await admin.from("yad2_item_cache").update({ claim_token: null }).eq("item_id", claimedItem).eq("claim_token", claimedToken);
      const pooled = await readMarketPool(admin, {}, 1, `https://www.yad2.co.il/realestate/item/${claimedItem}`);
      if (pooled[0]) {
        const { data: original } = await admin.from("market_listings").select("last_seen_at").eq("source", "yad2").eq("external_id", claimedItem).limit(1).maybeSingle();
        await admin.from("yad2_item_cache").update({ payload: pooled[0], fetched_at: original?.last_seen_at ?? null }).eq("item_id", claimedItem);
        return json({ success: true, cached: true, stale: true, served_from: "pool_stale", results: pooled, detail: "לא ניתן לרענן כרגע; מוצגים הפרטים האחרונים שנשמרו." });
      }
    }
    console.error("[yad2-unlocker] error", e);
    return json({ source: "yad2", connected: false, error: "scrape_failed", results: [], detail: String(e?.message ?? e), bd_trace: bdTrace });
  }
});
