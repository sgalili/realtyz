import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { useActiveWorkspaceOwnerId } from '@/hooks/useWorkspace';
import { useAuth } from '@/hooks/useAuth';

export type AutoMatchDraftItem = { key: string; title: string; url: string | null; source: string; availability: string; must_haves: string[]; open_house: string | null };
export type RitaDraft = { id: string; target_lead_id: string | null; target_label: string | null; proposed_content: string; edited_content: string | null; platform: string; created_at: string; metadata?: { auto_match?: boolean; direction?: 'client' | 'reverse'; auto_match_items?: AutoMatchDraftItem[] } | null };

/** Pending semi-auto replies Rita prepared for the active workspace; nothing here is ever sent automatically. */
export function useRitaDrafts() {
  const { user } = useAuth();
  const owner = useActiveWorkspaceOwnerId() ?? user?.id ?? null;
  const query = useQuery({
    queryKey: ['rita-drafts', owner],
    enabled: !!owner,
    refetchInterval: 20_000,
    queryFn: async () => {
      const { data, error } = await (supabase as any).from('approval_queue')
        .select('id,target_lead_id,target_label,proposed_content,edited_content,platform,created_at,metadata')
        .eq('user_id', owner).eq('content_type', 'chat_reply').eq('status', 'pending')
        .order('created_at', { ascending: false }).limit(200);
      if (error) throw error;
      return (data ?? []) as RitaDraft[];
    },
  });
  return { drafts: query.data ?? [], isLoading: query.isLoading };
}

export async function markRitaDraftSent(id: string, status: 'posted' | 'rejected') {
  const now = new Date().toISOString();
  const { data: { user } } = await supabase.auth.getUser();
  await (supabase as any).from('approval_queue').update(status === 'posted'
    ? { status, posted_at: now, posted_by: user?.id, approved_at: now, approved_by: user?.id }
    : { status, rejected_at: now, rejected_by: user?.id, rejection_reason: 'נדחה על ידי המתווך' }).eq('id', id);
}
