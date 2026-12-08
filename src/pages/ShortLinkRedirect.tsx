import { useEffect, useMemo, useState } from "react";
import { useParams } from "@/lib/router-compat";
import { supabase } from "@/integrations/supabase/client";
import { Loader2 } from "lucide-react";

/**
 * Extracts { phone, text } from any WhatsApp URL flavour
 * (wa.me, api.whatsapp.com/send, web.whatsapp.com/send, whatsapp://send).
 */
function parseWhatsApp(longUrl: string): { phone: string; text: string } | null {
  try {
    const u = new URL(longUrl.replace(/^whatsapp:\/\//i, "https://whatsapp.local/"));
    const host = u.hostname.toLowerCase();
    const isWa =
      host === "wa.me" ||
      host.endsWith("whatsapp.com") ||
      host === "whatsapp.local" ||
      host === "api.whatsapp.com";
    if (!isWa) return null;
    const fromPath = u.pathname.replace(/[^\d]/g, "");
    const phone = (u.searchParams.get("phone") || fromPath || "").replace(/\D/g, "");
    const text = u.searchParams.get("text") || "";
    if (!phone) return null;
    return { phone, text };
  } catch {
    return null;
  }
}

/**
 * Public short-link handler.
 *
 * WhatsApp links open the NATIVE app instantly through the `whatsapp://send`
 * scheme (works inside the Facebook / Instagram in-app browsers, where
 * api.whatsapp.com triggers an App Store download screen). If the scheme does
 * not take over within a short grace period we fall back to the wa.me
 * universal link, and we always render a manual button as a last resort.
 */
export default function ShortLinkRedirect() {
  const { slug } = useParams<{ slug: string }>();
  const [error, setError] = useState<string | null>(null);
  const [manualUrl, setManualUrl] = useState<string | null>(null);

  const [target, setTarget] = useState<string | null>(null);

  const wa = useMemo(() => (target ? parseWhatsApp(target) : null), [target]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      if (!slug) {
        setError("קישור לא תקין");
        return;
      }
      try {
        const { data, error: fnError } = await supabase.functions.invoke("shortlink-resolve", {
          body: { slug },
        });
        if (cancelled) return;
        const longUrl = (data as any)?.long_url as string | undefined;
        if (fnError || !longUrl) {
          setError("הקישור לא נמצא או פג תוקף.");
          return;
        }
        setTarget(longUrl);
      } catch {
        if (!cancelled) setError("שגיאה בפתיחת השיחה. נסו שוב.");
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [slug]);

  useEffect(() => {
    if (!target) return;
    const raw = parseWhatsApp(target);
    // Facebook campaign links (utm_source=facebook) tag the WhatsApp opener so
    // the resulting lead is counted under "קמפיין פייסבוק".
    const fromFb = new URLSearchParams(window.location.search).get("utm_source") === "facebook";
    const parsed = raw && fromFb ? { ...raw, text: `${raw.text ?? ""}\n[src:fb]`.trim() } : raw;
    if (!parsed) {
      // Only follow destinations on our own domains — never arbitrary sites.
      let dest: string | null = null;
      try {
        const u = new URL(target);
        const here = new URLSearchParams(window.location.search);
        const trusted = u.protocol === "https:" && (/(?:^|\.)(?:toraff|realtyz)\.co\.il$/i.test(u.hostname) || u.hostname === window.location.hostname);
        if (trusted) {
          for (const k of ["utm_source", "utm_medium"]) { const v = here.get(k); if (v && !u.searchParams.has(k)) u.searchParams.set(k, v); }
          dest = u.toString();
        }
      } catch { /* invalid */ }
      if (!dest) { setError("הקישור לא נמצא או פג תוקף."); return; }
      window.location.replace(dest);
      return;
    }
    const query = `phone=${parsed.phone}${parsed.text ? `&text=${encodeURIComponent(parsed.text)}` : ""}`;
    const nativeUrl = `whatsapp://send?${query}`;
    const universalUrl = `https://wa.me/${parsed.phone}${
      parsed.text ? `?text=${encodeURIComponent(parsed.text)}` : ""
    }`;
    setManualUrl(universalUrl);

    void nativeUrl;
    // Universal link only: the OS hands wa.me to the installed app.
    window.location.replace(universalUrl);
  }, [target]);

  return (
    <div dir="rtl" className="min-h-screen flex items-center justify-center bg-slate-50 px-6">
      <div className="text-center max-w-md">
        {error ? (
          <>
            <h1 className="text-2xl font-semibold text-slate-900 mb-2">לא הצלחנו לפתוח את השיחה</h1>
            <p className="text-slate-600">{error}</p>
            <a href="https://toraff.co.il" className="inline-block mt-6 text-emerald-600 underline">
              חזרה לאתר
            </a>
          </>
        ) : (
          <>
            <Loader2 className="mx-auto h-8 w-8 animate-spin text-emerald-600 mb-4" />
            <h1 className="text-xl font-semibold text-slate-900">פותחים עבורכם וואטסאפ…</h1>
            <p className="text-slate-600 mt-2">השיחה תיפתח כעת באפליקציה.</p>
            {(manualUrl || wa) && (
              <a
                href={manualUrl ?? "#"}
                target="_blank"
                rel="noopener noreferrer"
                className="mt-6 inline-block rounded-lg bg-emerald-600 px-5 py-3 font-semibold text-white"
              >
                פתיחת וואטסאפ עכשיו
              </a>
            )}
          </>
        )}
      </div>
    </div>
  );
}
