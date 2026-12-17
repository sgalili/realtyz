import { useEffect, useState } from 'react';
import { supabase } from '@/integrations/supabase/client';

// One repair per user per visit, shared by every place that shows the same person.
const repairs = new Map<string, Promise<string | null>>();

/**
 * A profile photo that heals itself: when the stored image fails to load, the server looks for the person's
 * photo again (sign in provider, then WhatsApp) and keeps a lasting copy. Returns null when there is none,
 * so the caller shows a generic avatar instead of a broken image.
 */
export function useHealedAvatar(userId: string | null | undefined, url: string | null | undefined) {
  const [src, setSrc] = useState<string | null>(url ?? null);
  useEffect(() => { setSrc(url ?? null); }, [url]);
  const onError = () => {
    setSrc(null);
    if (!userId) return;
    let job = repairs.get(userId);
    if (!job) {
      job = supabase.functions.invoke('sync-owner-wa-avatar', { body: { owner_id: userId, refresh: true } })
        .then(({ data }) => (typeof data?.avatar_url === 'string' && data.avatar_url !== url ? data.avatar_url : null))
        .catch(() => null);
      repairs.set(userId, job);
    }
    void job.then(next => { if (next) setSrc(next); });
  };
  return { src, onError };
}
