import { useCallback, useRef, useState } from 'react';
import { supabase } from '@/integrations/supabase/client';

export type RitaThread = { id: string; title: string | null; last_message_at: string };
type Row = { role: string; content: string; payload: Record<string, unknown> | null; created_at: string };

// ai_chat_threads is newer than the generated types; until its migration runs the chat keeps one conversation.
const threads = () => (supabase.from as unknown as (t: string) => ReturnType<typeof supabase.from>)('ai_chat_threads') as any;

/** Separate conversations with Rita, like ChatGPT: the latest one opens by default, new ones are created on the first message. */
export function useRitaThreads(userId: string | undefined, ownerId: string | null | undefined) {
  const [list, setList] = useState<RitaThread[]>([]);
  const listRef = useRef<RitaThread[]>([]);
  listRef.current = list;
  const [activeId, setActiveId] = useState<string | null>(null);
  const [supported, setSupported] = useState(false);
  const activeRef = useRef<string | null>(null);
  const creating = useRef<Promise<string | null> | null>(null);
  const select = (id: string | null) => { activeRef.current = id; setActiveId(id); };

  const messagesOf = useCallback(async (threadId: string | null, legacy: boolean): Promise<Row[]> => {
    if (!userId || !ownerId) return [];
    if (!legacy && !threadId) return [];
    let q = supabase.from('ai_drawer_history').select('role, content, payload, created_at').eq('user_id', userId).eq('workspace_owner_id', ownerId);
    if (!legacy) q = (q as any).eq('thread_id', threadId);
    const { data } = await q.order('created_at', { ascending: true });
    return (data ?? []) as Row[];
  }, [userId, ownerId]);

  /** First load: the thread list and the messages of the latest thread (or the single legacy history). */
  const load = useCallback(async (): Promise<Row[]> => {
    if (!userId || !ownerId) return [];
    const { data, error } = await threads().select('id, title, last_message_at').eq('user_id', userId).eq('workspace_owner_id', ownerId).order('last_message_at', { ascending: false });
    if (error) { setSupported(false); return messagesOf(null, true); }
    setSupported(true);
    const rows = (data ?? []) as RitaThread[];
    setList(rows);
    select(rows[0]?.id ?? null);
    return messagesOf(rows[0]?.id ?? null, false);
  }, [userId, ownerId, messagesOf]);

  /** The thread a new message goes to; created on demand so an empty "new chat" leaves nothing behind. */
  const ensure = useCallback(async (): Promise<string | null> => {
    if (!supported || !userId || !ownerId) return null;
    if (activeRef.current) return activeRef.current;
    creating.current ??= (async () => {
      const { data, error } = await threads().insert({ user_id: userId, workspace_owner_id: ownerId }).select('id, title, last_message_at').single();
      creating.current = null;
      if (error || !data) return null;
      select((data as RitaThread).id);
      setList(l => [data as RitaThread, ...l]);
      return (data as RitaThread).id;
    })();
    return creating.current;
  }, [supported, userId, ownerId]);

  /** Keeps the list order and the title (first question) fresh after a message. */
  const touch = useCallback((id: string, role: string, content: string) => {
    setList(l => {
      const t = l.find(x => x.id === id); if (!t) return l;
      const next = { ...t, last_message_at: new Date().toISOString(), title: t.title ?? (role === 'user' ? content.replace(/\s+/g, ' ').slice(0, 40) : null) };
      return [next, ...l.filter(x => x.id !== id)];
    });
  }, []);

  const open = useCallback(async (id: string) => { select(id); return messagesOf(id, false); }, [messagesOf]);
  const startNew = useCallback(() => select(null), []);
  const rename = useCallback(async (id: string, title: string) => {
    const clean = title.trim().slice(0, 60);
    setList(l => l.map(t => t.id === id ? { ...t, title: clean || null } : t));
    return !(await threads().update({ title: clean || null }).eq('id', id)).error;
  }, []);
  /** Deletes a conversation and its messages. Returns the thread to show next (the latest remaining). */
  const remove = useCallback(async (id: string): Promise<{ ok: boolean; next: string | null }> => {
    const { error } = await threads().delete().eq('id', id);
    if (error) return { ok: false, next: activeRef.current };
    const rest = listRef.current.filter(t => t.id !== id);
    setList(rest);
    if (activeRef.current === id) select(rest[0]?.id ?? null);
    return { ok: true, next: activeRef.current };
  }, []);
  /** Empties the open conversation but keeps it. */
  const clear = useCallback(async (): Promise<boolean> => {
    if (!userId || !ownerId) return false;
    let q = supabase.from('ai_drawer_history').delete().eq('user_id', userId).eq('workspace_owner_id', ownerId);
    if (supported) { if (!activeRef.current) return true; q = (q as any).eq('thread_id', activeRef.current); }
    return !(await q).error;
  }, [userId, ownerId, supported]);

  return { list, activeId, supported, load, ensure, touch, open, startNew, rename, remove, clear };
}
