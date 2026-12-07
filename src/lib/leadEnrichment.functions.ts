import { createServerFn } from '@tanstack/react-start';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';
import { z } from 'zod';
import type { Json } from '@/integrations/supabase/types';
import { ISRAELI_CITIES } from '@/data/israeliCities';
import {
  ENRICHMENT_FIELD_LABELS,
  extractLeadHistoryEnrichments,
  type EnrichmentCandidate,
  type EnrichmentConflict,
  type EnrichmentFieldKey,
  type EnrichmentValue,
  type LeadHistorySource,
} from './leadHistoryEnrichment';

export interface EnrichedField extends EnrichmentCandidate {
  label: string;
}

export interface LeadHistoryEnrichmentSummary {
  filled: EnrichedField[];
  preservedFields: EnrichmentFieldKey[];
  conflicts: EnrichmentConflict[];
  sourceCount: number;
  skippedOccupied: EnrichmentFieldKey[];
}

const CHANNEL_LABELS: Record<string, string> = {
  whatsapp: 'WhatsApp',
  messenger: 'Messenger',
  facebook: 'Facebook',
  instagram: 'Instagram',
  telegram: 'Telegram',
  email: 'דוא״ל',
  sms: 'SMS',
  phone: 'טלפון',
  task: 'משימה',
};

function channelLabel(channel: unknown): string {
  const key = String(channel ?? '').toLowerCase();
  return CHANNEL_LABELS[key] ?? (key ? key : 'ערוץ לא מסומן');
}

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {};
}

export const enrichLeadFromHistory = createServerFn({ method: 'POST' })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ leadId: z.string().uuid(), workspaceId: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }): Promise<LeadHistoryEnrichmentSummary> => {
    const db = context.supabase;
    const leadResult = await db.from('leads')
      .select('id,workspace_owner_id,city,address,preferences,notes,created_at,is_demo')
      .eq('id', data.leadId)
      .eq('workspace_owner_id', data.workspaceId)
      .maybeSingle();
    if (leadResult.error) throw new Error('טעינת כרטיס הלקוח נכשלה');
    if (!leadResult.data || leadResult.data.is_demo) throw new Error('כרטיס הלקוח אינו זמין במרחב העבודה');
    const lead = leadResult.data;
    const preferences = asRecord(lead.preferences);

    const [messages, chats, activities] = await Promise.all([
      db.from('messages')
        .select('id,content,created_at,direction,sender_type,channel,platform')
        .eq('lead_id', data.leadId)
        .order('created_at', { ascending: true }),
      db.from('chat_history')
        .select('id,content,created_at,role')
        .eq('lead_id', data.leadId)
        .order('created_at', { ascending: true }),
      db.from('interaction_activity_log')
        .select('id,content,created_at,platform,action_type,actor_type')
        .eq('workspace_owner_id', data.workspaceId)
        .or(`thread_key.eq.lead:${data.leadId},metadata->>lead_id.eq.${data.leadId}`)
        .order('created_at', { ascending: true }),
    ]);
    if (messages.error || chats.error || activities.error) {
      throw new Error('לא ניתן היה לקרוא את כל מקורות ההיסטוריה; לא בוצעה השלמה חלקית');
    }

    const sources: LeadHistorySource[] = [];
    for (const row of messages.data ?? []) {
      if (!row.content) continue;
      const channel = row.channel ?? row.platform;
      sources.push({
        id: row.id,
        type: 'message',
        label: `הודעת ${channelLabel(channel)}`,
        channel,
        content: row.content,
        createdAt: row.created_at,
        clientStatement: row.direction === 'inbound' || row.sender_type === 'voter',
      });
    }
    for (const row of chats.data ?? []) {
      if (!row.content) continue;
      sources.push({
        id: row.id,
        type: 'chat',
        label: 'היסטוריית צ׳אט',
        channel: 'chat',
        content: row.content,
        createdAt: row.created_at,
        clientStatement: row.role === 'user',
      });
    }
    for (const row of activities.data ?? []) {
      if (!row.content) continue;
      sources.push({
        id: row.id,
        type: 'activity',
        label: `פעילות ${channelLabel(row.platform)}`,
        channel: row.platform,
        content: row.content,
        createdAt: row.created_at,
        clientStatement: false,
      });
    }

    const noteValues = [
      lead.notes,
      preferences['notes'],
      preferences['homely_notes'],
      preferences['summary'],
      asRecord(preferences['homely_raw'])['comments1'],
    ];
    noteValues.forEach((value, index) => {
      if (typeof value !== 'string' || !value.trim()) return;
      sources.push({
        id: `lead-note:${lead.id}:${index}`,
        type: 'note',
        label: 'הערות בכרטיס הלקוח',
        channel: 'note',
        content: value,
        createdAt: lead.created_at,
        clientStatement: false,
      });
    });

    const imported = asRecord(asRecord(preferences['crm_import'])['data']);
    for (const [key, value] of Object.entries(imported)) {
      if (typeof value !== 'string' || !value.trim()) continue;
      sources.push({
        id: `crm-import:${lead.id}:${key}`,
        type: 'import',
        label: 'תיעוד ייבוא CRM',
        channel: 'crm_import',
        content: `${key}: ${value}`,
        createdAt: lead.created_at,
        clientStatement: false,
      });
    }

    const extraction = extractLeadHistoryEnrichments({
      city: lead.city,
      address: lead.address,
      preferences,
      sources,
      knownCities: ISRAELI_CITIES,
    });

    let applied: Array<{ fieldKey: EnrichmentFieldKey; value: EnrichmentValue }> = [];
    let skippedOccupied: EnrichmentFieldKey[] = [];
    if (extraction.candidates.length) {
      const applyResult = await db.rpc('apply_lead_history_enrichment', {
        _lead_id: data.leadId,
        _candidates: extraction.candidates as unknown as Json,
      });
      if (applyResult.error) throw new Error('השמירה המאובטחת של ההשלמות נכשלה');
      const result = asRecord(applyResult.data);
      applied = (Array.isArray(result['applied']) ? result['applied'] : []) as Array<{ fieldKey: EnrichmentFieldKey; value: EnrichmentValue }>;
      skippedOccupied = (Array.isArray(result['skipped']) ? result['skipped'] : [])
        .filter((item) => asRecord(item)['reason'] === 'occupied')
        .map((item) => asRecord(item)['fieldKey'] as EnrichmentFieldKey);
    }

    const filled = applied.flatMap((item) => {
      const candidate = extraction.candidates.find((entry) => entry.fieldKey === item.fieldKey);
      return candidate ? [{ ...candidate, value: item.value, label: ENRICHMENT_FIELD_LABELS[item.fieldKey] }] : [];
    });

    return {
      filled,
      preservedFields: [...new Set([...extraction.preservedFields, ...skippedOccupied])],
      conflicts: extraction.conflicts,
      sourceCount: sources.length,
      skippedOccupied,
    };
  });
