import { supabase } from '@/integrations/supabase/client';

const intl = (phone: string) => { const d = String(phone ?? '').replace(/\D/g, ''); return d.startsWith('0') ? `972${d.slice(1)}` : d; };

/** Rita's own WhatsApp conversation with these phones (kept apart in rita_live_messages), shaped as client chat messages
 *  so every chat window shows the whole history. Readable only by a Super Admin (RLS); callers pass it only in their own workspace. */
export async function fetchRitaLiveHistory(phones: (string | null | undefined)[], leadId: string | null): Promise<any[]> {
  const list = [...new Set(phones.filter(Boolean).map(p => intl(p!)).filter(p => p.length >= 11))];
  if (!list.length) return [];
  const { data: sessions } = await (supabase as any).from('rita_live_sessions').select('id').eq('channel', 'whatsapp').in('phone', list);
  const ids = ((sessions ?? []) as { id: string }[]).map(s => s.id);
  if (!ids.length) return [];
  const { data } = await (supabase as any).from('rita_live_messages').select('id, role, content, created_at, delivery_status, media, external_id')
    .in('session_id', ids).order('created_at', { ascending: true }).limit(1000);
  return ((data ?? []) as any[]).filter(m => m.role === 'user' || m.role === 'assistant' || m.role === 'admin').map(m => {
    const inbound = m.role === 'user';
    return { id: `rita:${m.id}`, lead_id: leadId, direction: inbound ? 'inbound' : 'outbound', sender_type: inbound ? 'lead' : m.role === 'admin' ? 'agent' : 'ai',
      content: m.content, channel: 'whatsapp', platform: 'whatsapp', created_at: m.created_at,
      metadata: { official: true, rita_live: true, status: m.delivery_status ?? undefined, wa_message_id: m.external_id ?? undefined } };
  });
}

/** Merge, dropping a Rita copy of a message the client chat already holds (same side, same text, within two minutes). */
export function mergeRitaHistory<T extends { content?: string | null; direction?: string | null; created_at: string; metadata?: any }>(base: T[], rita: T[]): T[] {
  const norm = (s?: string | null) => String(s ?? '').replace(/\s+/g, ' ').trim();
  const ext = new Set(base.map(m => m.metadata?.wa_message_id || m.metadata?.message_id).filter(Boolean));
  const extra = rita.filter(r => !(r.metadata?.wa_message_id && ext.has(r.metadata.wa_message_id)) && !base.some(b => b.direction === r.direction && norm(b.content) === norm(r.content)
    && Math.abs(new Date(b.created_at).getTime() - new Date(r.created_at).getTime()) < 120_000));
  return [...base, ...extra].sort((a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime());
}
