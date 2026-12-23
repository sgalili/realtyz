import { supabase } from '@/integrations/supabase/client';

/** The property a campaign screen was opened for (?listing= or the first of ?properties=). */
export function listingFromUrl(): string | null {
  if (typeof window === 'undefined') return null;
  const params = new URLSearchParams(window.location.search);
  const id = params.get('listing') || (params.get('properties') || '').split(',').map(s => s.trim()).filter(Boolean)[0] || '';
  return /^[0-9a-f-]{36}$/i.test(id) ? id : null;
}

/** Links a launched campaign (each of its batches) to its property, so the property card counts and lists it. Never blocks a launch. */
export async function recordListingCampaign(input: { listingId: string | null; workspace: string; channel: string; batches: string[]; name?: string | null }) {
  if (!input.listingId || !input.batches.length) return;
  const rows = input.batches.map(batch => ({ listing_id: input.listingId, workspace_owner_id: input.workspace, channel: input.channel, batch, name: input.name ?? null }));
  await (supabase as any).from('listing_campaigns').upsert(rows, { onConflict: 'listing_id,batch', ignoreDuplicates: true }).then(() => undefined, () => undefined);
}

export type ListingCampaignRow = { key: string; channel: string; name: string; createdAt: string; total: number; sent: number; failed: number; waiting: number; cancelled: number };

type QueueRow = { status: string | null; payload: Record<string, unknown> | null; created_at: string; target_label: string | null };

const summarize = (key: string, channel: string, name: string, createdAt: string, rows: QueueRow[]): ListingCampaignRow => ({
  key, channel, name, createdAt, total: rows.length,
  sent: rows.filter(r => r.status === 'completed').length,
  failed: rows.filter(r => r.status === 'failed').length,
  cancelled: rows.filter(r => r.status === 'cancelled').length,
  waiting: rows.filter(r => !['completed', 'failed', 'cancelled'].includes(String(r.status))).length,
});

/** Every campaign tied to the property, newest first: WhatsApp launches through the link table, Facebook group posts by their listing. */
export async function loadListingCampaigns(listingId: string): Promise<ListingCampaignRow[]> {
  const db = supabase as any;
  const [links, fb] = await Promise.all([
    db.from('listing_campaigns').select('batch,channel,name,created_at').eq('listing_id', listingId).order('created_at', { ascending: false }).limit(200),
    db.from('campaign_activity_queue').select('status,payload,created_at,target_label').eq('activity_type', 'fb_group_post').eq('payload->>listing_id', listingId).limit(1000),
  ]);
  const linkRows = (links.data ?? []) as { batch: string; channel: string; name: string | null; created_at: string }[];
  const batches = linkRows.map(r => r.batch);
  const wa = batches.length ? await db.from('campaign_activity_queue').select('status,payload,created_at,target_label').in('payload->>wa_batch', batches).limit(5000) : { data: [] };
  const byBatch = new Map<string, QueueRow[]>();
  for (const row of (wa.data ?? []) as QueueRow[]) { const b = String(row.payload?.wa_batch ?? ''); byBatch.set(b, [...(byBatch.get(b) ?? []), row]); }
  const out: ListingCampaignRow[] = linkRows.map(r => {
    const rows = byBatch.get(r.batch) ?? [];
    return summarize(r.batch, r.channel, r.name || String(rows[0]?.payload?.campaign_name ?? '') || 'קמפיין וואטסאפ', r.created_at, rows);
  });
  const fbGroups = new Map<string, QueueRow[]>();
  for (const row of (fb.data ?? []) as QueueRow[]) { const k = String(row.payload?.campaign_log_id ?? row.created_at.slice(0, 16)); fbGroups.set(k, [...(fbGroups.get(k) ?? []), row]); }
  for (const [k, rows] of fbGroups) out.push(summarize(`fb:${k}`, 'facebook', String(rows[0]?.payload?.campaign_name ?? '') || 'פרסום בקבוצות פייסבוק', rows.map(r => r.created_at).sort()[0], rows));
  return out.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

/** One short Hebrew status for a campaign row. */
export function listingCampaignStatus(row: ListingCampaignRow): { label: string; tone: 'success' | 'warning' | 'destructive' | 'muted' } {
  if (!row.total) return { label: 'נוצר', tone: 'muted' };
  if (row.waiting) return { label: row.sent ? `בשליחה ${row.sent}/${row.total}` : 'ממתין בתור', tone: 'warning' };
  if (row.cancelled === row.total) return { label: 'בוטל', tone: 'muted' };
  if (row.failed && !row.sent) return { label: 'נכשל', tone: 'destructive' };
  if (row.failed) return { label: `הושלם חלקית ${row.sent}/${row.total}`, tone: 'warning' };
  return { label: `הושלם ${row.sent}/${row.total}`, tone: 'success' };
}
