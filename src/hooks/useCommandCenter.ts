import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/hooks/useAuth';
import { useActiveWorkspaceOwnerId } from '@/hooks/useWorkspace';
import { fetchAllPages } from '@/lib/fetchAllPages';
import { listingThumbOf } from '@/hooks/usePropertyNotes';
import {
  CRM_IMPORT_ACTIVITY,
  CRM_IMPORT_TASK,
  importedTaskAction,
  importedTaskDueAt,
  importedTaskPriority,
  importedTaskProperty,
  importedTaskStatus,
  importedTaskTitle,
  isClosedTaskStatus,
  crmImportData,
  crmLeadId,
  crmText,
  type CrmImportRow,
} from '@/lib/crmImport';

export type CommandTask = {
  id: string;
  source: 'task' | 'imported_task' | 'imported_activity' | 'meeting' | 'note';
  title: string;
  description: string | null;
  priority: 'high' | 'medium' | 'low';
  status: string;
  dueAt: string | null;
  leadId: string | null;
  leadName: string | null;
  leadPhone: string | null;
  listingId: string | null;
  listingLabel: string | null;
  listingMeta: string | null;
  listingDealType: 'rent' | 'sell' | null;
  listingThumb: string | null;
  actionType: string | null;
  /** Contact profile picture, shown in every list view. */
  leadAvatar: string | null;
  leadRitaMode?: string | null;
  leadAutopilot?: boolean | null;
  /** A source-only property reference; it is not presented as active inventory. */
  relatedProperty: string | null;
  /** False only when the broker turned Google Calendar publishing off for this item. */
  calendarSync?: boolean;
};



const PRIORITY_WEIGHT: Record<string, number> = { high: 0, medium: 1, low: 2 };

// `property_type` is not a listings column. Keep the task card's property-type
// label by reading the existing JSON fields used by the property detail page.
export const COMMAND_CENTER_LISTING_COLUMNS = 'id, property_title, address, house_number, city, neighborhood, deal_type, media_photos, image_url, features, attributes';

export function listingPropertyTypeOf(listing: any): string | null {
  const value = listing?.features?.property_type ?? listing?.attributes?.property_type ?? listing?.attributes?.text;
  return typeof value === 'string' && value.trim() ? value.trim() : null;
}

export const ACTION_TYPE_LABEL: Record<string, string> = {
  follow_up: 'מעקב',
  property_search: 'איתור נכס',
  property_matching: 'התאמת נכסים',
  status_check: 'בדיקת סטטוס',
  marketing_followup: 'מעקב שיווקי',
  business_collaboration: 'שיתוף פעולה',
  call: 'שיחת טלפון',
  meeting: 'פגישה',
};

export const TASK_STATUS_LABEL: Record<string, string> = {
  open: 'פתוח',
  on_hold: 'בהמתנה',
  waiting_for_response: 'ממתין לתשובת לקוח',
  pending: 'ממתין',
  scheduled: 'מתוזמן',
  'פתוח': 'פתוח',
  'בוצע': 'בוצע',
  'הושלם': 'הושלם',
  'סגור': 'סגור',
  'בוטל': 'בוטל',
  'מוקפא': 'מוקפא',
};

export const NOTE_ACTION_LABEL: Record<string, string> = {
  note: 'הערה',
  interaction: 'סיכום שיחה',
  message: 'הודעת וואטסאפ',
};

/** A logged WhatsApp message that was sent (not a written note) belongs with the conversations, never with the notes. */
export function noteKindOf(n: { action_type?: string | null; platform?: string | null; content?: string | null; metadata?: unknown }): string {
  const kind = String(n.action_type ?? 'note');
  if (kind !== 'note') return kind;
  const m = (n.metadata ?? {}) as { kind?: string };
  if ((n.platform && n.platform !== 'internal') || /^nudge/.test(String(m.kind ?? '')) || /^הוואטסאפ/.test(String(n.content ?? '').trim())) return 'message';
  return kind;
}

export function useCommandCenterTasks() {
  const { user } = useAuth();
  // Every query is filtered by the ACTIVE workspace so nothing from another
  // workspace can ever appear here, even for super admins.
  const ownerId = useActiveWorkspaceOwnerId();

  return useQuery({
    queryKey: ['command-center-tasks', user?.id ?? 'anon', ownerId ?? 'none'],
    enabled: !!user && !!ownerId,
    staleTime: 0,
    refetchOnMount: 'always',
    refetchInterval: 20_000,
    queryFn: async (): Promise<CommandTask[]> => {
      const [rawItems, meetingsRows, notes, importedTasks, importedCalls] = await Promise.all([
        fetchAllPages<any>((from, to) => (supabase as any)
          .from('scheduled_items')
          .select('id, title, content, item_type, status, scheduled_for, metadata')
          .eq('workspace_owner_id', ownerId)
          .order('scheduled_for', { ascending: true })
          .range(from, to)),
        fetchAllPages<any>((from, to) => (supabase as any)
          .from('meetings')
          .select('id, title, description, starts_at, status, lead_id, lead_name, lead_phone, metadata')
          .eq('workspace_owner_id', ownerId)
          .order('starts_at', { ascending: true })
          .range(from, to)),
        fetchAllPages<any>((from, to) => (supabase as any)
          .from('interaction_activity_log')
          .select('id, action_type, platform, content, metadata, created_at')
          .eq('workspace_owner_id', ownerId)
          .in('action_type', ['note', 'interaction'])
          .order('created_at', { ascending: false })
          .range(from, to)),
        fetchAllPages<any>((from, to) => (supabase as any)
          .from('interaction_activity_log')
          .select('id, action_type, platform, content, metadata, created_at')
          .eq('workspace_owner_id', ownerId)
          .eq('action_type', CRM_IMPORT_TASK)
          .order('created_at', { ascending: true })
          .range(from, to)),
        fetchAllPages<any>((from, to) => (supabase as any)
          .from('interaction_activity_log')
          .select('id, action_type, platform, content, metadata, created_at')
          .eq('workspace_owner_id', ownerId)
          .eq('action_type', CRM_IMPORT_ACTIVITY)
          .eq('platform', 'phone')
          .order('created_at', { ascending: false })
          .range(from, to)),
      ]);
      const POST_TYPES = new Set(['social_post', 'sms_campaign', 'whatsapp_blast', 'push']);
      const items = rawItems.filter(
        (r) => !POST_TYPES.has(String(r.item_type ?? '').toLowerCase()),
      );
      const importedTaskRows = importedTasks as CrmImportRow[];
      const importedCallRows = importedCalls as CrmImportRow[];

      const leadIds = new Set<string>();
      const listingIds = new Set<string>();
      for (const r of items) {
        const m = (r.metadata ?? {}) as any;
        if (m.lead_id) leadIds.add(m.lead_id);
        if (m.listing_id) listingIds.add(m.listing_id);
      }
      for (const row of [...importedTaskRows, ...importedCallRows]) {
        const leadId = crmLeadId(row);
        if (leadId) leadIds.add(leadId);
      }
      const meetings: any[] = meetingsRows.filter((m: any) => String(m.status ?? '').toLowerCase() !== 'cancelled');
      for (const m of meetings) { if (m.lead_id) leadIds.add(m.lead_id); if (m.metadata?.listing_id) listingIds.add(m.metadata.listing_id); }

      for (const n of notes) {
        const nid = (n.metadata ?? {})?.lead_id;
        if (nid) leadIds.add(nid);
        const lid = (n.metadata ?? {})?.listing_id;
        if (lid) listingIds.add(lid);
      }

      const [leadsRes, listingsRes] = await Promise.all([
        leadIds.size
          ? (supabase as any)
              .from('leads')
              .select('id, full_name, phone_number, profile_picture_url, rita_mode, ai_autopilot')
              .eq('workspace_owner_id', ownerId)
              .in('id', Array.from(leadIds))
          : Promise.resolve({ data: [] }),
        listingIds.size
          ? (supabase as any)
              .from('listings')
              .select(COMMAND_CENTER_LISTING_COLUMNS)
              .in('id', Array.from(listingIds))
          : Promise.resolve({ data: [] }),
      ]);

      const leadMap = new Map<string, any>(
        (leadsRes?.data ?? []).map((l: any) => [l.id, l]),
      );
      const listingMap = new Map<string, any>(
        (listingsRes?.data ?? []).map((l: any) => [l.id, l]),
      );
      const labelOfListing = (l: any) =>
        l ? (l.property_title || [l.address, l.city].filter(Boolean).join(', ') || 'נכס') : null;
      const metaOfListing = (l: any) => {
        if (!l) return null;
        const street = [l.address, l.house_number].filter(Boolean).join(' ');
        return [
          listingPropertyTypeOf(l),
          l.city,
          l.neighborhood,
          l.deal_type === 'rent' ? 'השכרה' : l.deal_type ? 'מכירה' : null,
          street,
        ].filter(Boolean).join(' · ') || null;
      };

      const tasks: CommandTask[] = items.map((r) => {
        const m = (r.metadata ?? {}) as any;
        const followup = (m.crm_followup ?? {}) as any;
        const lead = m.lead_id ? leadMap.get(m.lead_id) : null;
        const listing = m.listing_id ? listingMap.get(m.listing_id) : null;
        const rawPriority = String(m.priority ?? followup.priority ?? 'medium').toLowerCase();
        return {
          id: r.id,
          source: 'task',
          title: lead?.full_name
            ? `${ACTION_TYPE_LABEL[followup.action_type ?? m.action_type] ?? 'משימה'} · ${lead.full_name}`
            : String(r.title ?? 'משימה'),
          description: followup.description ?? r.content ?? null,
          priority: (PRIORITY_WEIGHT[rawPriority] !== undefined ? rawPriority : 'medium') as CommandTask['priority'],
          status: String(r.status ?? 'open'),
          dueAt: followup.due_at ?? r.scheduled_for ?? null,
          leadId: lead ? m.lead_id : null,
          leadName: lead?.full_name ?? null,
          leadPhone: lead?.phone_number ?? null,
          listingId: m.listing_id ?? null,
          listingLabel: labelOfListing(listing),
          listingMeta: metaOfListing(listing),
          listingDealType: listing?.deal_type === 'rent' ? 'rent' : listing?.deal_type ? 'sell' : null,
          listingThumb: listingThumbOf(listing),
          actionType: followup.action_type ?? m.action_type ?? null,
          leadAvatar: lead?.profile_picture_url ?? null, leadRitaMode: lead?.rita_mode ?? null, leadAutopilot: lead?.ai_autopilot ?? null,
          relatedProperty: null,
          calendarSync: m.calendar_sync !== false,
        };
      });

      for (const row of importedTaskRows) {
        const leadId = crmLeadId(row);
        const lead = leadId ? leadMap.get(leadId) : null;
        const data = crmImportData(row);
        const action = importedTaskAction(row);
        const sourceName = crmText(data['שם איש קשר']);
        tasks.push({
          id: row.id,
          source: 'imported_task',
          title: lead?.full_name || sourceName
            ? `${action ?? 'משימה'} · ${lead?.full_name ?? sourceName}`
            : importedTaskTitle(row),
          description: row.content ?? importedTaskTitle(row),
          priority: importedTaskPriority(row),
          status: importedTaskStatus(row),
          dueAt: importedTaskDueAt(row),
          leadId: lead ? leadId : null,
          leadName: lead?.full_name ?? sourceName,
          leadPhone: lead?.phone_number ?? null,
          listingId: null,
          listingLabel: null,
          listingMeta: null,
          listingDealType: null,
          listingThumb: null,
          actionType: action,
          leadAvatar: lead?.profile_picture_url ?? null, leadRitaMode: lead?.rita_mode ?? null, leadAutopilot: lead?.ai_autopilot ?? null,
          relatedProperty: importedTaskProperty(row),
        });
      }

      for (const row of importedCallRows) {
        const leadId = crmLeadId(row);
        const lead = leadId ? leadMap.get(leadId) : null;
        const data = crmImportData(row);
        tasks.push({
          id: row.id,
          source: 'imported_activity',
          title: lead?.full_name ?? crmText(data['שם איש קשר']) ?? row.content?.split('\n')[0] ?? 'שיחה',
          description: row.content,
          priority: 'low',
          status: 'note',
          dueAt: row.created_at,
          leadId: lead ? leadId : null,
          leadName: lead?.full_name ?? crmText(data['שם איש קשר']),
          leadPhone: lead?.phone_number ?? null,
          listingId: null,
          listingLabel: null,
          listingMeta: null,
          listingDealType: null,
          listingThumb: null,
          actionType: 'imported_call',
          leadAvatar: lead?.profile_picture_url ?? null, leadRitaMode: lead?.rita_mode ?? null, leadAutopilot: lead?.ai_autopilot ?? null,
          relatedProperty: crmText(data['נכס קשור']),
        });
      }

      for (const mt of meetings) {
        const lead = mt.lead_id ? leadMap.get(mt.lead_id) : null;
        tasks.push({
          id: mt.id,
          source: 'meeting',
          title: mt.title || `פגישה · ${lead?.full_name ?? mt.lead_name ?? 'לקוח'}`,
          description: mt.description ?? null,
          priority: 'high',
          status: String(mt.status ?? 'scheduled'),
          dueAt: mt.starts_at ?? null,
          leadId: lead ? mt.lead_id : null,
          leadName: lead?.full_name ?? mt.lead_name ?? null,
          leadPhone: lead?.phone_number ?? mt.lead_phone ?? null,
          listingId: mt.metadata?.listing_id ?? null,
          listingLabel: labelOfListing(listingMap.get(mt.metadata?.listing_id)),
          listingMeta: metaOfListing(listingMap.get(mt.metadata?.listing_id)),
          listingDealType: null,
          listingThumb: listingThumbOf(listingMap.get(mt.metadata?.listing_id)),
          actionType: mt.metadata?.action_type === 'call' ? 'call' : 'meeting',
          leadAvatar: lead?.profile_picture_url ?? null, leadRitaMode: lead?.rita_mode ?? null, leadAutopilot: lead?.ai_autopilot ?? null,
          relatedProperty: null,
        });
      }

      for (const n of notes) {
        const m = (n.metadata ?? {}) as any;
        const lead = m.lead_id ? leadMap.get(m.lead_id) : null;
        const listing = m.listing_id ? listingMap.get(m.listing_id) : null;
        const kind = noteKindOf(n);
        tasks.push({
          id: n.id,
          source: 'note',
          title: lead?.full_name
            ? `${NOTE_ACTION_LABEL[kind] ?? 'הערה'} · ${lead.full_name}`
            : (labelOfListing(listing) ?? NOTE_ACTION_LABEL[kind] ?? 'הערה'),
          description: n.content ?? null,
          priority: 'low',
          status: 'note',
          dueAt: n.created_at ?? null,
          leadId: lead ? m.lead_id : null,
          leadName: lead?.full_name ?? null,
          leadPhone: lead?.phone_number ?? null,
          listingId: m.listing_id ?? null,
          listingLabel: labelOfListing(listing),
          listingMeta: metaOfListing(listing),
          listingDealType: listing?.deal_type === 'rent' ? 'rent' : listing?.deal_type ? 'sell' : null,
          listingThumb: listingThumbOf(listing),
          actionType: kind,
          leadAvatar: lead?.profile_picture_url ?? null, leadRitaMode: lead?.rita_mode ?? null, leadAutopilot: lead?.ai_autopilot ?? null,
          relatedProperty: null,
        });
      }


      // Every card shows its property's photo: a task without one borrows it from
      // the property named in it, or from the property linked to its client.
      const missing = tasks.filter((t) => !t.listingThumb);
      if (missing.length) {
        const missingLeads = Array.from(new Set(missing.map((t) => t.leadId).filter(Boolean) as string[]));
        const names = Array.from(new Set(missing.map((t) => (t.relatedProperty ?? '').trim()).filter(Boolean)));
        const [linksRes, byNameRes] = await Promise.all([
          missingLeads.length
            ? (supabase as any).from('lead_listings').select('lead_id, listing_id, created_at').in('lead_id', missingLeads).order('created_at', { ascending: false }).limit(1000)
            : Promise.resolve({ data: [] }),
          names.length
            ? (supabase as any).from('listings').select(COMMAND_CENTER_LISTING_COLUMNS).eq('workspace_owner_id', ownerId).in('property_title', names).limit(200)
            : Promise.resolve({ data: [] }),
        ]);
        const leadListing = new Map<string, string>();
        for (const row of (linksRes?.data ?? []) as any[]) if (!leadListing.has(row.lead_id)) leadListing.set(row.lead_id, row.listing_id);
        const byName = new Map<string, any>();
        for (const l of (byNameRes?.data ?? []) as any[]) { listingMap.set(l.id, l); if (l.property_title && !byName.has(l.property_title.trim())) byName.set(l.property_title.trim(), l); }
        const extraIds = Array.from(new Set(Array.from(leadListing.values()).filter((id) => !listingMap.has(id))));
        if (extraIds.length) {
          const { data: extra } = await (supabase as any).from('listings').select(COMMAND_CENTER_LISTING_COLUMNS).in('id', extraIds);
          for (const l of (extra ?? []) as any[]) listingMap.set(l.id, l);
        }
        for (const t of missing) {
          const listing = (t.listingId && listingMap.get(t.listingId))
            || byName.get((t.relatedProperty ?? '').trim())
            || (t.leadId ? listingMap.get(leadListing.get(t.leadId) ?? '') : null);
          if (!listing) continue;
          t.listingThumb = listingThumbOf(listing);
          if (!t.listingId) {
            t.listingId = listing.id;
            t.listingLabel = labelOfListing(listing);
            t.listingMeta = metaOfListing(listing);
          }
        }
      }

      tasks.sort((a, b) => {
        const aClosed = isClosedTaskStatus(a.status);
        const bClosed = isClosedTaskStatus(b.status);
        if (aClosed !== bClosed) return aClosed ? 1 : -1;
        const now = Date.now();
        const aOver = a.source !== 'note' && (a.dueAt ? new Date(a.dueAt).getTime() < now : false);
        const bOver = b.source !== 'note' && (b.dueAt ? new Date(b.dueAt).getTime() < now : false);
        if (aOver !== bOver) return aOver ? -1 : 1;
        const pa = PRIORITY_WEIGHT[a.priority] ?? 1;
        const pb = PRIORITY_WEIGHT[b.priority] ?? 1;
        if (pa !== pb) return pa - pb;
        const da = a.dueAt ? new Date(a.dueAt).getTime() : Number.MAX_SAFE_INTEGER;
        const db = b.dueAt ? new Date(b.dueAt).getTime() : Number.MAX_SAFE_INTEGER;
        return da - db;
      });

      return tasks;
    },
  });
}

export type CommandMetrics = {
  activeLeads: number;
  marketedListings: number;
  awaitingClientReply: number;
};

export function useCommandCenterMetrics() {
  const { user } = useAuth();

  return useQuery({
    queryKey: ['command-center-metrics', user?.id ?? 'anon'],
    enabled: !!user,
    staleTime: 60_000,
    queryFn: async (): Promise<CommandMetrics> => {
      const activeLeads = async () => {
        const { count } = await (supabase as any)
          .from('leads')
          .select('*', { count: 'exact', head: true })
          .not('interaction_outcome', 'in', '("won","lost","ghosted")');
        return count ?? 0;
      };

      const marketedListings = async () => {
        const { count } = await (supabase as any)
          .from('listings')
          .select('*', { count: 'exact', head: true })
          .eq('status', 'live');
        return count ?? 0;
      };

      // Awaiting client reply = leads whose most recent message came from us.
      const awaitingClientReply = async () => {
        const { data } = await (supabase as any)
          .from('messages')
          .select('lead_id, sender_type, created_at')
          .not('lead_id', 'is', null)
          .order('created_at', { ascending: false })
          .limit(2000);
        if (!Array.isArray(data)) return 0;
        const latest = new Map<string, string>();
        for (const row of data) {
          if (!latest.has(row.lead_id)) latest.set(row.lead_id, row.sender_type);
        }
        let n = 0;
        latest.forEach((sender) => {
          if (sender === 'agent' || sender === 'ai') n += 1;
        });
        return n;
      };

      const [a, b, c] = await Promise.all([
        activeLeads().catch(() => 0),
        marketedListings().catch(() => 0),
        awaitingClientReply().catch(() => 0),
      ]);
      return { activeLeads: a, marketedListings: b, awaitingClientReply: c };
    },
  });
}

/* ───────── Posts & publishing activity (published + scheduled) ───────── */

export const POST_ITEM_TYPES = ['social_post', 'sms_campaign', 'whatsapp_blast', 'push'] as const;

export type PostActivity = {
  id: string;
  title: string;
  content: string | null;
  channel: string | null;
  status: string;
  when: string | null;
  scheduled: boolean;
  source: 'scheduled_item' | 'queue';
};

export const POST_STATUS_LABEL: Record<string, string> = {
  posted: 'פורסם',
  sent: 'נשלח',
  published: 'פורסם',
  completed: 'הושלם',
  in_progress: 'בפרסום',
  approved: 'מאושר לתזמון',
  scheduled: 'מתוזמן',
  pending: 'ממתין לפרסום',
  draft: 'טיוטה',
  failed: 'נכשל',
  error: 'נכשל',
};

export const CHANNEL_LABEL: Record<string, string> = {
  facebook: 'פייסבוק',
  instagram: 'אינסטגרם',
  whatsapp: 'וואטסאפ',
  sms: 'SMS',
  email: 'אימייל',
  push: 'התראה',
};

export function useCommandCenterPosts() {
  const { user } = useAuth();
  const ownerId = useActiveWorkspaceOwnerId();

  return useQuery({
    queryKey: ['command-center-posts', user?.id ?? 'anon', ownerId ?? 'none'],
    enabled: !!user && !!ownerId,
    staleTime: 0,
    refetchOnMount: 'always',
    refetchInterval: 15_000,
    queryFn: async (): Promise<PostActivity[]> => {
      const [itemsRes, queueRes] = await Promise.all([
        (supabase as any)
          .from('scheduled_items')
          .select('id, title, content, item_type, channel, status, scheduled_for')
          .eq('workspace_owner_id', ownerId)
          .in('item_type', POST_ITEM_TYPES as unknown as string[])
          .order('scheduled_for', { ascending: false })
          .limit(60),
        (supabase as any)
          .from('campaign_activity_queue')
          .select('id, activity_type, target_label, status, scheduled_for, payload')
          .eq('workspace_owner_id', ownerId)
          .order('scheduled_for', { ascending: false })
          .limit(40),
      ]);

      const out: PostActivity[] = [];
      const now = Date.now();

      for (const r of (Array.isArray(itemsRes?.data) ? itemsRes.data : [])) {
        const when = r.scheduled_for ?? null;
        out.push({
          id: `si-${r.id}`,
          title: String(r.title || 'קמפיין'),
          content: r.content ?? null,
          channel: r.channel ?? null,
          status: String(r.status ?? 'draft'),
          when,
          scheduled: !!when && new Date(when).getTime() > now,
          source: 'scheduled_item',
        });
      }

      for (const q of (Array.isArray(queueRes?.data) ? queueRes.data : [])) {
        const when = q.scheduled_for ?? null;
        const payload = (q.payload ?? {}) as any;
        out.push({
          id: `q-${q.id}`,
          title: q.target_label || payload.title || 'פרסום לקבוצה',
          content: payload.body ?? null,
          channel: String(q.activity_type ?? '').startsWith('fb') ? 'facebook' : null,
          status: String(q.status ?? 'pending'),
          when,
          scheduled: !!when && new Date(when).getTime() > now,
          source: 'queue',
        });
      }

      out.sort((a, b) => {
        if (a.scheduled !== b.scheduled) return a.scheduled ? -1 : 1;
        const ta = a.when ? new Date(a.when).getTime() : 0;
        const tb = b.when ? new Date(b.when).getTime() : 0;
        return a.scheduled ? ta - tb : tb - ta;
      });

      return out.slice(0, 40);
    },
  });
}

/* ───────── Deletions ───────── */

/** Permanently remove a task card (reminder, note, call summary or meeting). */
export async function deleteCommandTask(task: CommandTask) {
  if (task.source === 'imported_task' || task.source === 'imported_activity') throw new Error('הרשומה נשמרת לתיעוד ולא נמחקת ממסך המטלות');
  if (task.source === 'task') {
    const { error } = await (supabase as any).from('scheduled_items').delete().eq('id', task.id);
    if (error) throw error;
    return;
  }
  if (task.source === 'note') {
    const { error } = await (supabase as any).from('interaction_activity_log').delete().eq('id', task.id);
    if (error) throw error;
    return;
  }
  const { error } = await (supabase as any).from('meetings').delete().eq('id', task.id);
  if (error) throw error;
}

/** Permanently remove a scheduled/published post card. */
export async function deletePostActivity(post: PostActivity) {
  const rawId = post.id.replace(/^(si|q)-/, '');
  const table = post.source === 'queue' ? 'campaign_activity_queue' : 'scheduled_items';
  const { error } = await (supabase as any).from(table).delete().eq('id', rawId);
  if (error) throw error;
}

/* ───────── Editing ───────── */

export type CommandTaskEdit = {
  title?: string;
  description?: string | null;
  dueAt?: string | null;
  priority?: string;
  leadId?: string | null;
  leadName?: string | null;
  leadPhone?: string | null;
  calendarSync?: boolean;
};

/**
 * Update a quick-action card in place (reminder / note / call summary / meeting).
 * Notes only carry content; tasks and meetings also carry a title and due date.
 */
export async function updateCommandTask(task: CommandTask, edit: CommandTaskEdit) {
  if (task.source === 'note') {
    const { error } = await (supabase as any)
      .from('interaction_activity_log')
      .update({ content: (edit.description ?? '') || null })
      .eq('id', task.id);
    if (error) throw error;
    return;
  }

  if (task.source === 'imported_task') {
    const { data: current, error: readError } = await (supabase as any)
      .from('interaction_activity_log')
      .select('metadata')
      .eq('id', task.id)
      .maybeSingle();
    if (readError) throw readError;
    const metadata = { ...((current?.metadata ?? {}) as Record<string, unknown>) };
    const data = { ...((metadata.data ?? {}) as Record<string, unknown>) };
    if (edit.description !== undefined) data['תיאור'] = edit.description;
    if (edit.dueAt !== undefined) {
      metadata.due_at = edit.dueAt;
      data['תאריך יעד'] = edit.dueAt ? edit.dueAt.slice(0, 10) : null;
    }
    if (edit.priority !== undefined) data['עדיפות'] = edit.priority === 'high' ? 'גבוהה' : edit.priority === 'low' ? 'נמוכה' : 'רגילה';
    if (edit.leadId !== undefined) {
      metadata.lead_id = edit.leadId;
      data['שם איש קשר'] = edit.leadName;
    }
    metadata.data = data;
    const { error } = await (supabase as any)
      .from('interaction_activity_log')
      .update({ content: edit.description ?? task.description, metadata })
      .eq('id', task.id)
      .eq('action_type', CRM_IMPORT_TASK);
    if (error) throw error;
    return;
  }

  if (task.source === 'meeting') {
    const patch: Record<string, unknown> = {};
    if (edit.title !== undefined) patch.title = edit.title;
    if (edit.description !== undefined) patch.description = edit.description;
    if (edit.dueAt !== undefined) patch.starts_at = edit.dueAt;
    if (edit.leadId !== undefined) patch.lead_id = edit.leadId;
    if (edit.leadName !== undefined) patch.lead_name = edit.leadName;
    if (edit.leadPhone !== undefined) patch.lead_phone = edit.leadPhone;
    const { error } = await (supabase as any).from('meetings').update(patch).eq('id', task.id);
    if (error) throw error;
    return;
  }

  const patch: Record<string, unknown> = {};
  if (edit.title !== undefined) patch.title = edit.title;
  if (edit.description !== undefined) patch.content = edit.description;
  if (edit.dueAt !== undefined) patch.scheduled_for = edit.dueAt;

  // Contact + urgency live in the row metadata, so they are merged in place.
  if (edit.priority !== undefined || edit.leadId !== undefined || edit.calendarSync !== undefined) {
    const { data: current } = await (supabase as any)
      .from('scheduled_items')
      .select('metadata')
      .eq('id', task.id)
      .maybeSingle();
    const metadata = { ...((current?.metadata ?? {}) as Record<string, unknown>) };
    if (edit.priority !== undefined) metadata.priority = edit.priority;
    if (edit.calendarSync !== undefined) metadata.calendar_sync = edit.calendarSync;
    if (edit.leadId !== undefined) {
      metadata.lead_id = edit.leadId;
      metadata.lead_name = edit.leadName ?? null;
    }
    patch.metadata = metadata;
  }

  const { error } = await (supabase as any).from('scheduled_items').update(patch).eq('id', task.id);
  if (error) throw error;
}
