import { supabase } from '@/lib/supabaseClient';
import type { CampaignCountRow } from '@/lib/campaignCounts';

export type SidebarCampaignRow = CampaignCountRow & { has_unsent?: boolean | null };
export type SidebarCountSources = {
  threads: any[];
  orphanPhones: unknown[];
  campaigns: SidebarCampaignRow[];
  personalWaBatches: number;
};

const list = (value: unknown): any[] => (Array.isArray(value) ? value : []);

/** The database's compact summary for the sidebar counters. */
export function parseSidebarCountSources(raw: unknown): SidebarCountSources {
  const data = raw && typeof raw === 'object' ? raw as Record<string, unknown> : {};
  return {
    threads: list(data['threads']),
    orphanPhones: list(data['orphan_phones']),
    campaigns: list(data['campaigns']) as SidebarCampaignRow[],
    personalWaBatches: Number(data['personal_wa_batches']) || 0,
  };
}

/** One small request instead of downloading every client, message and campaign record. */
export async function fetchSidebarCountSources(workspaceOwnerId: string): Promise<SidebarCountSources> {
  const { data, error } = await (supabase as any).rpc('sidebar_count_sources', { _ws: workspaceOwnerId });
  if (error) throw error;
  return parseSidebarCountSources(data);
}
