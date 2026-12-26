import { supabase } from '@/lib/supabaseClient';
import { CRM_IMPORT_ACTIVITY, CRM_IMPORT_TASK, crmLeadId } from '@/lib/crmImport';
import { fetchAllPages } from '@/lib/fetchAllPages';
import { groupByIdentity, normalizePhoneKey } from '@/lib/threadIdentity';

type ConversationCountInput = {
  leads: any[];
  messages: any[];
  crmActivities: any[];
  orphanMessages: any[];
};

/** Uses the same qualification and identity merging rules as the visible inbox list. */
export function countUnifiedConversations({ leads, messages, crmActivities, orphanMessages }: ConversationCountInput): number {
  const messageLeadIds = new Set(messages.map(message => message.lead_id).filter(Boolean));
  const importedLeadIds = new Set(
    crmActivities
      .filter(row => row.action_type === CRM_IMPORT_ACTIVITY)
      .map(row => crmLeadId(row))
      .filter(Boolean),
  );
  const conversational = leads.filter(lead => lead?.id && (messageLeadIds.has(lead.id) || importedLeadIds.has(lead.id)));
  return countConversationThreads(conversational, orphanMessages.map(message => message?.metadata?.sender_phone));
}

/** The count for clients already known to have a conversation, plus phone-only senders. */
export function countConversationThreads(conversational: any[], orphanSenderPhones: unknown[]): number {
  const orphanMessages: any[] = orphanSenderPhones.map(phone => ({ metadata: { sender_phone: phone } }));
  const knownPhones = new Set(conversational.map(lead => normalizePhoneKey(lead.phone_number)).filter(Boolean));
  const orphanPhones = new Map<string, any>();
  for (const message of orphanMessages) {
    const phone = message?.metadata?.sender_phone;
    if (phone && !orphanPhones.has(phone)) orphanPhones.set(phone, message);
  }
  const synthetic = [...orphanPhones.keys()]
    .filter(phone => {
      const key = normalizePhoneKey(phone);
      return !key || !knownPhones.has(key);
    })
    .map(phone => ({
      id: `phone:${phone}`,
      full_name: null,
      phone_number: phone,
      _synthetic: true,
    }));
  return groupByIdentity([...synthetic, ...conversational]).length;
}

export async function fetchWorkspaceConversationCount(workspaceOwnerId: string): Promise<number> {
  const [leads, messages, crmActivities, orphanMessages] = await Promise.all([
    fetchAllPages<any>((from, to) => supabase.from('leads').select('*').eq('workspace_owner_id', workspaceOwnerId).order('last_interaction_at', { ascending: false }).range(from, to)),
    fetchAllPages<any>((from, to) => supabase.from('messages').select('id,lead_id,created_at,metadata').order('created_at', { ascending: false }).range(from, to)),
    fetchAllPages<any>((from, to) => supabase.from('interaction_activity_log').select('id,action_type,metadata,created_at').eq('workspace_owner_id', workspaceOwnerId).in('action_type', [CRM_IMPORT_ACTIVITY, CRM_IMPORT_TASK]).order('created_at', { ascending: true }).range(from, to)),
    fetchAllPages<any>((from, to) => supabase.from('messages').select('id,lead_id,created_at,metadata').is('lead_id', null).order('created_at', { ascending: false }).range(from, to)),
  ]);
  return countUnifiedConversations({ leads, messages, crmActivities, orphanMessages });
}
