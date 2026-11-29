import { supabase } from '@/integrations/supabase/client';

export const INITIAL_BROKER_IMPORT_CAP = 5;
export type TargetImportResult = { kind: 'started' | 'needs_url' | 'busy' | 'error'; message: string };

/** Starts a Super Admin import of Yad2 property cards into one existing pending broker account. */
export async function startTargetBrokerImport(userId: string, maxListings: number, url?: string): Promise<TargetImportResult> {
  const { data, error } = await supabase.functions.invoke('admin-broker-import-queue', { body: { action: 'start_target_broker', user_id: userId, max_listings: Math.min(50, Math.max(1, maxListings)), ...(url?.trim() ? { url: url.trim() } : {}) } });
  if (error || data?.error) {
    let message = typeof data?.error === 'string' ? data.error : '';
    try { const body = await (error as { context?: Response })?.context?.json?.(); if (typeof body?.error === 'string') message = body.error; } catch { /* no body */ }
    return { kind: 'error', message: message || 'הפעלת ייבוא הנכסים נכשלה' };
  }
  if (data?.needs_url) return { kind: 'needs_url', message: data.license_searched ? 'לא נמצא עמוד יד2 לפי מספר הרישיון. הוסיפו קישור לעמוד המשרד ביד2 כדי לייבא נכסים.' : 'אין מספר רישיון לאיתור. הוסיפו קישור לעמוד המשרד ביד2 כדי לייבא נכסים.' };
  if (data?.busy) return { kind: 'busy', message: 'ייבוא אחר פעיל כרגע. נסו שוב בסיומו.' };
  return { kind: 'started', message: `ייבוא של עד ${maxListings} נכסים התחיל` };
}
