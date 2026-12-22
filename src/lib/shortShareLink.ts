import { supabase } from '@/integrations/supabase/client';
import { shortLinkUrl } from '../../supabase/functions/_shared/trackedLink';

/** A short, tracked toraff.co.il/l/<code>-<label> link for what a broker sends a client; the long link only if that fails. */
export async function shortShareUrl(url: string, label?: string | null): Promise<string> {
  try {
    const { data, error } = await (supabase as any).rpc('create_my_short_link', { _target: url, _source: 'property_share' });
    if (!error && typeof data === 'string' && /^[0-9a-z]{6,16}$/.test(data)) return shortLinkUrl(data, label);
  } catch { /* keep the long link */ }
  return url;
}

/** The same short link, with its code, so the sharer can follow its clicks. */
export async function shortShareLink(url: string, label?: string | null): Promise<{ url: string; code: string | null }> {
  try {
    const { data, error } = await (supabase as any).rpc('create_my_short_link', { _target: url, _source: 'property_share' });
    if (!error && typeof data === 'string' && /^[0-9a-z]{6,16}$/.test(data)) return { url: shortLinkUrl(data, label), code: data };
  } catch { /* keep the long link */ }
  return { url, code: null };
}
