// Outbound fetch guard for caller- or page-supplied URLs (SSRF protection).
// Blocks non-http(s) schemes, credentials in URLs, non-standard ports, localhost/internal
// hostnames and any host that resolves to a private, loopback, link-local or metadata address.
// Redirects are followed manually (max 3) and every hop is re-validated. Bodies are size-capped.

const BLOCKED_HOST = /(^localhost$)|(\.localhost$)|(\.local$)|(\.internal$)|(^metadata\.google\.internal$)/i;

function ipv4Private(ip: string): boolean {
  const p = ip.split(".").map(Number);
  if (p.length !== 4 || p.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) return true;
  const [a, b] = p;
  return a === 0 || a === 10 || a === 127 || (a === 100 && b >= 64 && b <= 127) || (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 192 && b === 0) ||
    (a === 198 && (b === 18 || b === 19)) || a >= 224;
}

function ipv6Private(ip: string): boolean {
  const v = ip.toLowerCase().replace(/^\[|\]$/g, "");
  if (v === "::" || v === "::1") return true;
  const mapped = v.match(/::ffff:(\d+\.\d+\.\d+\.\d+)$/);
  if (mapped) return ipv4Private(mapped[1]);
  return /^(fc|fd|fe8|fe9|fea|feb|ff)/.test(v) || v.startsWith("64:ff9b:");
}

const isIPv4 = (h: string) => /^\d{1,3}(\.\d{1,3}){3}$/.test(h);
const isIPv6 = (h: string) => h.includes(":");

export class UnsafeUrlError extends Error {}

/** Throws UnsafeUrlError when the URL may reach a non-public destination. */
export async function assertPublicUrl(raw: string, opts: { httpsOnly?: boolean } = {}): Promise<URL> {
  let u: URL;
  try { u = new URL(raw); } catch { throw new UnsafeUrlError("invalid_url"); }
  if (u.protocol !== "https:" && (opts.httpsOnly || u.protocol !== "http:")) throw new UnsafeUrlError("unsupported_scheme");
  if (u.username || u.password) throw new UnsafeUrlError("credentials_in_url");
  if (u.port && !["80", "443"].includes(u.port)) throw new UnsafeUrlError("blocked_port");
  const host = u.hostname.replace(/^\[|\]$/g, "");
  if (!host || BLOCKED_HOST.test(host)) throw new UnsafeUrlError("blocked_host");
  if (isIPv4(host)) { if (ipv4Private(host)) throw new UnsafeUrlError("blocked_address"); return u; }
  if (isIPv6(host)) { if (ipv6Private(host)) throw new UnsafeUrlError("blocked_address"); return u; }
  const addrs: string[] = [];
  for (const t of ["A", "AAAA"] as const) {
    try { addrs.push(...(await Deno.resolveDns(host, t))); } catch { /* no record */ }
  }
  if (!addrs.length) throw new UnsafeUrlError("unresolvable_host");
  if (addrs.some((a) => (isIPv4(a) ? ipv4Private(a) : ipv6Private(a)))) throw new UnsafeUrlError("blocked_address");
  return u;
}

export function isUnsafeUrlError(e: unknown): boolean { return e instanceof UnsafeUrlError; }

/** fetch() for untrusted URLs: validates each hop, caps redirects and adds a timeout. */
export async function safeFetch(
  raw: string,
  init: RequestInit & { timeoutMs?: number; maxRedirects?: number; httpsOnly?: boolean } = {},
): Promise<Response> {
  const { timeoutMs = 20_000, maxRedirects = 3, httpsOnly, ...rest } = init;
  let url = raw;
  for (let hop = 0; hop <= maxRedirects; hop++) {
    await assertPublicUrl(url, { httpsOnly });
    const res = await fetch(url, { ...rest, redirect: "manual", signal: rest.signal ?? AbortSignal.timeout(timeoutMs) });
    if (res.status >= 300 && res.status < 400 && res.headers.get("location")) {
      await res.body?.cancel();
      url = new URL(res.headers.get("location")!, url).toString();
      continue;
    }
    return res;
  }
  throw new UnsafeUrlError("too_many_redirects");
}

/** Reads a response body up to maxBytes; throws when larger. */
export async function readCapped(res: Response, maxBytes: number): Promise<Uint8Array<ArrayBuffer>> {
  const len = Number(res.headers.get("content-length") ?? 0);
  if (len && len > maxBytes) { await res.body?.cancel(); throw new UnsafeUrlError("too_large"); }
  const reader = res.body?.getReader();
  if (!reader) return new Uint8Array();
  const chunks: Uint8Array[] = []; let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > maxBytes) { await reader.cancel(); throw new UnsafeUrlError("too_large"); }
    chunks.push(value);
  }
  const out = new Uint8Array(total); let o = 0;
  for (const c of chunks) { out.set(c, o); o += c.byteLength; }
  return out;
}
