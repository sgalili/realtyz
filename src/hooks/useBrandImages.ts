import { useQuery } from '@tanstack/react-query';
import { useServerFn } from '@tanstack/react-start';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/hooks/useAuth';
import { useUserRole } from '@/hooks/useUserRole';
import { useActiveWorkspaceOwnerId } from '@/hooks/useWorkspace';
import { getPersonalWaProfile } from '@/lib/personalWhatsAppSetup.functions';

export type BrandImagesStatus = { avatarMissing: boolean; logoMissing: boolean };

const text = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim() : null);
const httpUrl = (v: unknown) => { const t = text(v); return t && /^https?:\/\//i.test(t) ? t : null; };

const OWN_STORAGE = `${String(import.meta.env.VITE_SUPABASE_URL ?? '').replace(/\/+$/, '')}/storage/v1/object/public/`;
/** A logo already saved in our own storage (not the Yad2 cache) is copied as a regular image, not as a Yad2 one. */
const fromYad2 = (url: string) => !url.startsWith(OWN_STORAGE) || url.startsWith(`${OWN_STORAGE}post-media-cache/yad2/`);

async function mirror(url: string, yad2: boolean): Promise<string | null> {
  try {
    const { data, error } = await supabase.functions.invoke('mirror-external-image', { body: { url, ...(yad2 ? { source: 'yad2' } : {}) } });
    if (error) throw error;
    return (data as { public_url?: string } | null)?.public_url ?? null;
  } catch { return null; }
}

/** A file in our own storage may have been deleted since the import; skip it instead of trying to copy it. */
async function stillThere(url: string): Promise<boolean> {
  if (fromYad2(url)) return true;
  try { return (await fetch(url, { method: 'HEAD' })).ok; } catch { return false; }
}

/** Saves the first candidate that can still be copied, trying only a few so a page load stays light. */
async function mirrorFirst(candidates: Array<string | null>): Promise<string | null> {
  for (const url of [...new Set(candidates.filter((u): u is string => !!u))].slice(0, 3)) {
    if (!(await stillThere(url))) continue;
    const saved = await mirror(url, fromYad2(url));
    if (saved) return saved;
  }
  return null;
}

/**
 * The broker's own photo and office logo. Missing ones are filled automatically first:
 * the WhatsApp profile photo, then the office logo and broker photo found on their Yad2 imports.
 * Only what is still missing afterwards is suggested to the broker.
 */
export function useBrandImages() {
  const { user } = useAuth();
  const workspace = useActiveWorkspaceOwnerId();
  const { isAgent, isManagingBroker } = useUserRole();
  const readWaProfile = useServerFn(getPersonalWaProfile);
  const ownWorkspace = !!user?.id && workspace === user.id;
  return useQuery({
    queryKey: ['brand-images', user?.id],
    enabled: ownWorkspace && !!(isAgent || isManagingBroker),
    staleTime: 60 * 60_000,
    retry: false,
    queryFn: async (): Promise<BrandImagesStatus> => {
      const uid = user!.id;
      const [{ data: profile }, { data: brand }] = await Promise.all([
        supabase.from('profiles').select('avatar_url').eq('id', uid).maybeSingle(),
        supabase.from('white_label_settings').select('logo_url,landscape_logo_url,agency_name').eq('user_id', uid).maybeSingle(),
      ]);
      let avatar = httpUrl(profile?.avatar_url);
      let logo = httpUrl(brand?.logo_url) || httpUrl(brand?.landscape_logo_url);

      // 1. The WhatsApp profile photo always comes first.
      if (!avatar) {
        try {
          const wa = await readWaProfile({ data: { workspace: uid } });
          const found = httpUrl(wa?.avatarUrl);
          const saved = found ? await mirror(found, false) : null;
          if (saved && !(await supabase.from('profiles').update({ avatar_url: saved }).eq('id', uid)).error) avatar = saved;
        } catch { /* not connected */ }
      }

      // 2. The office logo (and photo) from the broker's own Yad2 imports.
      if (!logo || !avatar) {
        const { data: rows } = await supabase.from('listings').select('source_metadata').eq('workspace_owner_id', uid).ilike('source', 'yad2%').order('created_at', { ascending: false }).limit(30);
        const metas = (rows ?? []).map(r => (r.source_metadata ?? {}) as Record<string, any>).flatMap(m => [m, (m.publisher ?? {}) as Record<string, any>]);
        if (!logo) {
          const office = metas.map(m => text(m.office_name) || text(m.agency_name)).find(Boolean);
          const saved = await mirrorFirst(metas.flatMap(m => [httpUrl(m.office_logo_url), httpUrl(m.agency_logo_url)]));
          if (saved) {
            const { error } = await supabase.from('white_label_settings').upsert({ user_id: uid, logo_url: saved, ...(!text(brand?.agency_name) && office ? { agency_name: office } : {}) } as never, { onConflict: 'user_id' });
            if (!error) logo = saved;
          }
        }
        if (!avatar) {
          const saved = await mirrorFirst(metas.flatMap(m => [httpUrl(m.broker_avatar_url), httpUrl(m.contact_avatar_url)]));
          if (saved && !(await supabase.from('profiles').update({ avatar_url: saved }).eq('id', uid)).error) avatar = saved;
        }
      }
      return { avatarMissing: !avatar, logoMissing: !logo };
    },
  });
}

const SNOOZE_KEY = 'brand-images-nudge-until';
export const BRAND_NUDGE_SNOOZE_DAYS = 14;
export function brandNudgeSnoozed() { try { return Number(localStorage.getItem(SNOOZE_KEY) ?? 0) > Date.now(); } catch { return false; } }
export function snoozeBrandNudge(days = BRAND_NUDGE_SNOOZE_DAYS) { try { localStorage.setItem(SNOOZE_KEY, String(Date.now() + days * 86_400_000)); } catch { /* noop */ } }

export function brandNudgeText(s: BrandImagesStatus) {
  const what = s.avatarMissing && s.logoMissing ? 'תמונת פרופיל ולוגו של המשרד' : s.avatarMissing ? 'תמונת פרופיל' : 'לוגו של המשרד';
  return { title: `כדאי להוסיף ${what}`, body: 'לקוחות ומתווכים סומכים יותר על מודעה עם פנים ולוגו, והנכסים שלך בולטים יותר בלוח ובשיתופים.' };
}
