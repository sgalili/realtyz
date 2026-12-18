import { supabase } from '@/integrations/supabase/client';

export type InviteDelivery = { status: string; at: string; error: unknown };

/** The latest WhatsApp state per user, page by page: the server returns at most 1000 rows a call. */
export async function fetchInviteDelivery(): Promise<Map<string, InviteDelivery>> {
  const out = new Map<string, InviteDelivery>();
  for (let from = 0; from < 50_000; from += 1000) {
    const { data, error } = await (supabase.rpc('admin_invite_delivery' as never) as unknown as { range: (a: number, b: number) => Promise<{ data: unknown; error: unknown }> }).range(from, from + 999);
    if (error) return out;
    const rows = (data ?? []) as { user_id: string; status: string; status_at: string; error?: unknown }[];
    for (const r of rows) out.set(r.user_id, { status: r.status, at: r.status_at, error: r.error ?? null });
    if (rows.length < 1000) break;
  }
  return out;
}
