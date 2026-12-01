import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

serve(async (req) => {
  try {
    const url = new URL(req.url);
    const pathParts = url.pathname.split("/");
    // Expected path: /smart-link/<short_code>
    const shortCode = pathParts[pathParts.length - 1];

    if (!shortCode || shortCode === "smart-link") {
      return new Response("Missing short code", { status: 400 });
    }

    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const supabaseKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const supabase = createClient(supabaseUrl, supabaseKey);

    // 1. Look up the tracking link
    const { data: link, error } = await supabase
      .from("tracking_links")
      .select("*")
      .eq("short_code", shortCode)
      .single();

    if (error || !link) {
      return new Response("Link not found", { status: 404 });
    }

    // 2. Increment click count
    await supabase
      .from("tracking_links")
      .update({ click_count: (link.click_count || 0) + 1 })
      .eq("id", link.id);

    // Lead tagging from an unauthenticated query parameter was removed: anyone
    // could rewrite any lead by guessing its ID. Clicks are still counted.

    // 4. Check if target_url is a WhatsApp link with pre-filled text
    const targetUrl = String(link.target_url ?? "");
    // Only redirect to trusted destinations (no open redirect).
    let safeTarget = false;
    try {
      const t = new URL(targetUrl);
      safeTarget = t.protocol === "https:" && /(^|\.)(wa\.me|whatsapp\.com|toraff\.co\.il|realtyz\.co\.il|kalpiz\.co\.il|omniai\.co\.il|yad2\.co\.il|madlan\.co\.il|facebook\.com|instagram\.com|lovable\.app)$/i.test(t.hostname);
    } catch { safeTarget = false; }
    if (!safeTarget) return new Response("Link not available", { status: 400 });

    // 5. Redirect
    return new Response(null, {
      status: 302,
      headers: { Location: targetUrl },
    });
  } catch (err) {
    console.error("Smart link error:", err);
    return new Response("Internal server error", { status: 500 });
  }
});
