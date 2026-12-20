/**
 * Property notes — every note attached to a listing.
 *
 * Sources:
 *  - `interaction_activity_log` rows (`action_type` note/interaction) whose
 *    metadata carries a `listing_id`.
 *  - `listings.office_notes` (the broker's own note written on the property).
 *
 * Notes are returned in FULL (never truncated) so the UI can print the whole
 * text under the property name in tables, cards and the Today's Tasks page.
 */
import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/hooks/useAuth';

export type PropertyNote = {
  id: string;
  listingId: string;
  content: string;
  createdAt: string | null;
  kind: 'note' | 'interaction' | 'office' | 'user';
  /** A note on a user card (Super Admin users page): the user it is about, opened from the tasks page. */
  userId?: string;
  metadata?: Record<string, unknown> | null;
  listingLabel: string | null;
  /** First allowed photo of the property — used as the card thumbnail. */
  listingThumb: string | null;
};

const NOTE_KIND_LABEL: Record<PropertyNote['kind'], string> = {
  note: 'הערה',
  interaction: 'סיכום שיחה',
  office: 'הערת משרד',
  user: 'הערה על משתמש',
};

export function propertyNoteKindLabel(kind: PropertyNote['kind']) {
  return NOTE_KIND_LABEL[kind] ?? 'הערה';
}

/** First usable photo URL out of a listing row. */
export function listingThumbOf(row: any): string | null {
  const photos = row?.media_photos;
  if (Array.isArray(photos)) {
    for (const p of photos) {
      const url = typeof p === 'string' ? p : (p?.url ?? p?.src);
      if (typeof url === 'string' && url.trim()) return url.trim();
    }
  }
  if (typeof row?.image_url === 'string' && row.image_url.trim()) return row.image_url.trim();
  return null;
}

async function fetchPropertyNotes(): Promise<PropertyNote[]> {
  const [logRes, listingRes] = await Promise.all([
    (supabase as any)
      .from('interaction_activity_log')
      .select('id, action_type, content, metadata, created_at')
      .in('action_type', ['note', 'interaction'])
      .order('created_at', { ascending: false })
      .limit(400),
    (supabase as any)
      .from('listings')
      .select('id, office_notes, property_title, address, city, updated_at, media_photos, image_url')
      .not('office_notes', 'is', null)
      .limit(400),
  ]);

  const listingRows: any[] = Array.isArray(listingRes?.data) ? listingRes.data : [];
  const labelOf = (l: any) =>
    l?.property_title || [l?.address, l?.city].filter(Boolean).join(', ') || null;

  const out: PropertyNote[] = [];

  const userIds = new Set<string>();
  for (const r of (Array.isArray(logRes?.data) ? logRes.data : [])) {
    const meta = (r.metadata ?? {}) as Record<string, any>;
    const content = String(r.content ?? '').trim();
    // A note written on a user card: open until marked done here (reminder sends are not notes).
    if (meta.source === 'super_admin_user_note') {
      if ((meta.kind ?? 'note') !== 'note' || meta.done || !meta.target_user_id || !content) continue;
      userIds.add(meta.target_user_id);
      out.push({ id: r.id, listingId: '', userId: meta.target_user_id, metadata: meta, content, createdAt: r.created_at ?? null, kind: 'user', listingLabel: null, listingThumb: null });
      continue;
    }
    const listingId = meta.listing_id;
    if (!listingId || !content) continue;
    out.push({
      id: r.id,
      listingId,
      content,
      createdAt: r.created_at ?? null,
      kind: r.action_type === 'interaction' ? 'interaction' : 'note',
      listingLabel: null,
      listingThumb: null,
    });
  }

  for (const l of listingRows) {
    const content = String(l.office_notes ?? '').trim();
    if (!content) continue;
    out.push({
      id: `office-${l.id}`,
      listingId: l.id,
      content,
      createdAt: l.updated_at ?? null,
      kind: 'office',
      listingLabel: labelOf(l),
      listingThumb: listingThumbOf(l),
    });
  }

  // User notes: the user's name and photo.
  if (userIds.size) {
    const { data } = await (supabase as any).from('profiles').select('id, full_name, avatar_url').in('id', [...userIds]);
    const map = new Map<string, any>((data ?? []).map((p: any) => [p.id, p]));
    for (const n of out) if (n.kind === 'user' && n.userId) { n.listingLabel = map.get(n.userId)?.full_name?.trim() || 'משתמש'; n.listingThumb = map.get(n.userId)?.avatar_url ?? null; }
  }

  // Resolve labels for log-based notes.
  const missing = Array.from(
    new Set(out.filter((n) => !n.listingLabel && n.listingId).map((n) => n.listingId)),
  );
  if (missing.length) {
    const { data } = await (supabase as any)
      .from('listings')
      .select('id, property_title, address, city, media_photos, image_url')
      .in('id', missing);
    const map = new Map<string, any>((data ?? []).map((l: any) => [l.id, l]));
    for (const n of out) {
      if (!n.listingLabel) n.listingLabel = labelOf(map.get(n.listingId));
      if (!n.listingThumb) n.listingThumb = listingThumbOf(map.get(n.listingId));
    }
  }

  out.sort((a, b) => {
    const ta = a.createdAt ? new Date(a.createdAt).getTime() : 0;
    const tb = b.createdAt ? new Date(b.createdAt).getTime() : 0;
    return tb - ta;
  });

  return out;
}

/** All property notes, newest first. */
export function usePropertyNotes() {
  const { user } = useAuth();
  return useQuery({
    queryKey: ['property-notes', user?.id ?? 'anon'],
    enabled: !!user,
    staleTime: 0,
    refetchOnMount: 'always',
    refetchInterval: 20_000,
    queryFn: fetchPropertyNotes,
  });
}

/** Notes grouped by listing id — for tables and cards. */
export function usePropertyNotesByListing() {
  const q = usePropertyNotes();
  const map = new Map<string, PropertyNote[]>();
  for (const n of q.data ?? []) {
    if (!n.listingId) continue;
    const arr = map.get(n.listingId);
    if (arr) arr.push(n);
    else map.set(n.listingId, [n]);
  }
  return { ...q, notesByListing: map };
}

/** Permanently delete a property note. */
export async function deletePropertyNote(note: PropertyNote) {
  if (note.kind === 'office') {
    const { error } = await (supabase as any)
      .from('listings')
      .update({ office_notes: null })
      .eq('id', note.listingId);
    if (error) throw error;
    return;
  }
  const { error } = await (supabase as any)
    .from('interaction_activity_log')
    .delete()
    .eq('id', note.id);
  if (error) throw error;
}

/** Mark a user note done: it leaves the tasks page and the user's card. */
export async function markUserNoteDone(note: PropertyNote) {
  const { error } = await (supabase as any)
    .from('interaction_activity_log')
    .update({ metadata: { ...(note.metadata ?? {}), done: true, done_at: new Date().toISOString() } })
    .eq('id', note.id);
  if (error) throw error;
}

/** Update a property note's text. */
export async function updatePropertyNote(note: PropertyNote, content: string) {
  const text = content.trim();
  if (note.kind === 'office') {
    const { error } = await (supabase as any)
      .from('listings')
      .update({ office_notes: text || null })
      .eq('id', note.listingId);
    if (error) throw error;
    return;
  }
  const { error } = await (supabase as any)
    .from('interaction_activity_log')
    .update({ content: text })
    .eq('id', note.id);
  if (error) throw error;
}
