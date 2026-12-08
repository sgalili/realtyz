import { useEffect } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useServerFn } from '@tanstack/react-start';
import { enrichLeadFromHistory } from '@/lib/leadEnrichment.functions';

const RECHECK_MS = 10 * 60_000;
const lastRun = new Map<string, number>();

/**
 * Silent background completion: fills only empty CRM fields from explicit history
 * facts, never overwrites, and renders nothing (no button, label or status).
 */
export default function LeadHistoryEnrichment({ lead }: { lead: { id: string; workspace_owner_id?: string | null; is_demo?: boolean | null } }) {
  const queryClient = useQueryClient();
  const runEnrichment = useServerFn(enrichLeadFromHistory);
  const isDemo = Boolean(lead.is_demo) || lead.id.startsWith('demo-');
  useEffect(() => {
    if (isDemo || !lead.workspace_owner_id) return;
    const last = lastRun.get(lead.id) ?? 0;
    if (Date.now() - last < RECHECK_MS) return;
    lastRun.set(lead.id, Date.now());
    let alive = true;
    void runEnrichment({ data: { leadId: lead.id, workspaceId: lead.workspace_owner_id } })
      .then(result => {
        if (!alive || (!result.filled.length && !result.requirementsAdded.length)) return;
        void queryClient.invalidateQueries({ queryKey: ['leads-infinite'] });
        void queryClient.invalidateQueries({ queryKey: ['lead-single'] });
        void queryClient.invalidateQueries({ queryKey: ['buyer-search'] });
      })
      .catch(() => { /* silent by design */ });
    return () => { alive = false; };
  }, [lead.id, lead.workspace_owner_id, isDemo, runEnrichment, queryClient]);
  return null;
}
