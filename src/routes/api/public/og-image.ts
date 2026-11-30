import { createFileRoute } from '@tanstack/react-router';

// Stable share-image URL: redirects to the image matching the current platform mode.
export const Route = createFileRoute('/api/public/og-image')({
  server: { handlers: { GET: async () => {
    let mode = 'brokers_only';
    try {
      const { supabaseAdmin } = await import('@/integrations/supabase/client.server');
      const { data } = await supabaseAdmin.from('platform_system_settings').select('platform_mode').limit(1).maybeSingle();
      if (data?.platform_mode === 'full_marketplace') mode = 'full_marketplace';
    } catch { /* default to brokers-only image */ }
    const file = mode === 'full_marketplace' ? '/og-market.png' : '/og-brokers.png';
    return new Response(null, { status: 302, headers: { Location: `https://toraff.co.il${file}?v=2`, 'Cache-Control': 'public, max-age=300' } });
  } } },
});
