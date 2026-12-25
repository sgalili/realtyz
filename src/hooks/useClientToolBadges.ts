import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';

export type ClientTaskRow = {
  id: string;
  title: string | null;
  content: string | null;
  status: string;
  scheduled_for: string | null;
  metadata: Record<string, any> | null;
};

export type ClientSignatureRow = {
  id: string;
  title: string | null;
  status: string | null;
  sent_at: string | null;
  signed_at: string | null;
  created_at: string;
};

const enabledFor = (leadId?: string | null) => !!leadId && !leadId.startsWith('demo-');

/** Every task saved for this client (open first, then history), newest due date first within each group. */
export function useClientTasks(leadId?: string | null) {
  return useQuery({
    queryKey: ['client-tasks', leadId],
    enabled: enabledFor(leadId),
    staleTime: 30_000,
    queryFn: async () => {
      const { data, error } = await (supabase as any)
        .from('scheduled_items')
        .select('id, title, content, status, scheduled_for, metadata')
        .eq('item_type', 'task')
        .eq('metadata->>lead_id', leadId)
        .order('scheduled_for', { ascending: false })
        .limit(100);
      if (error) throw error;
      const rows = (data || []) as ClientTaskRow[];
      const open = rows.filter(r => r.status === 'pending').sort((a, b) => String(a.scheduled_for).localeCompare(String(b.scheduled_for)));
      const done = rows.filter(r => r.status !== 'pending');
      return { open, done };
    },
  });
}

/** Signature documents for this client; "open" means sent or drafted but not yet signed. */
export function useClientSignatures(leadId?: string | null) {
  return useQuery({
    queryKey: ['closing-docs', leadId, 'badge'],
    enabled: enabledFor(leadId),
    staleTime: 30_000,
    queryFn: async () => {
      const { data, error } = await (supabase as any)
        .from('closing_documents')
        .select('id, title, status, sent_at, signed_at, created_at')
        .eq('lead_id', leadId)
        .order('created_at', { ascending: false });
      if (error) throw error;
      const rows = (data || []) as ClientSignatureRow[];
      const isOpen = (r: ClientSignatureRow) => !r.signed_at && !['signed', 'cancelled', 'canceled', 'voided'].includes(String(r.status));
      return { open: rows.filter(isOpen), done: rows.filter(r => !isOpen(r)) };
    },
  });
}

/** Count of inbound messages from this client that the viewer has not read yet. Never acknowledges anything. */
export function useClientUnreadCount(leadId?: string | null) {
  return useQuery({
    queryKey: ['client-unread-count', leadId],
    enabled: enabledFor(leadId),
    staleTime: 20_000,
    refetchInterval: 60_000,
    queryFn: async () => {
      const { data, error } = await (supabase as any)
        .from('messages')
        .select('id')
        .eq('lead_id', leadId)
        .eq('direction', 'inbound')
        .order('created_at', { ascending: false })
        .limit(50);
      if (error) throw error;
      const ids = ((data || []) as { id: string }[]).map(m => m.id);
      if (!ids.length) return 0;
      const { data: states, error: stateError } = await (supabase as any).rpc('chat_receipt_states', { _kind: 'inbox', _ids: ids });
      if (stateError) return 0;
      const read = new Set(((states || []) as any[]).filter(s => s.viewer_read).map(s => String(s.id ?? s.message_id)));
      return ids.filter(id => !read.has(id)).length;
    },
  });
}

/** All messages with the client, in every channel (WhatsApp, SMS, Rita), for the chats button badge. */
export function useClientMessageCount(leadId?: string | null) {
  return useQuery({
    queryKey: ['client-message-count', leadId],
    enabled: enabledFor(leadId),
    staleTime: 30_000,
    queryFn: async () => {
      const [m, c] = await Promise.all([
        (supabase as any).from('messages').select('id', { count: 'exact', head: true }).eq('lead_id', leadId),
        (supabase as any).from('chat_history').select('id', { count: 'exact', head: true }).eq('lead_id', leadId),
      ]);
      return Number(m.count ?? 0) + Number(c.count ?? 0);
    },
  });
}

/** Only the WhatsApp messages with the client (official and personal), for the green WhatsApp button. */
export function useClientWhatsAppMessageCount(leadId?: string | null) {
  return useQuery({
    queryKey: ['client-whatsapp-message-count', leadId],
    enabled: enabledFor(leadId),
    staleTime: 30_000,
    queryFn: async () => {
      const { count } = await (supabase as any).from('messages').select('id', { count: 'exact', head: true }).eq('lead_id', leadId)
        .or('channel.eq.whatsapp,platform.eq.whatsapp,channel.eq.whatsapp_personal');
      return Number(count ?? 0);
    },
  });
}
