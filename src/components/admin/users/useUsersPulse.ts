import { readAllPages } from '@/lib/readAllPages';
import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';

export type LastAction = { kind: string; at: string };
export type LastActivity = { user_id: string; last_at: string; last_kind: string; activity_count: number; last_sign_in_at?: string | null };

export type UserTools = { user_id: string; docs: number; campaigns: number; monitors: number; personal_wa: boolean };

export const ACTION_LABEL: Record<string, string> = { rita: 'כתב לריטה', listing: 'הוסיף נכס', lead: 'הוסיף לקוח', campaign: 'יצא לקמפיין', credit: 'פעולה בארנק', whatsapp: 'כתב לריטה בוואטסאפ', login: 'נכנס למערכת' };

/** Activity pulse of every account: the summary function when deployed, plus live counts and the latest real action read straight from the tables. */
export function useUsersPulse(ids: string[], enabled = true) {
  const lastActivity = useQuery({ queryKey: ['super-admin-users-last-activity'], enabled, staleTime: 60000, queryFn: async () => {
    // Every account, not only the first 1,000 rows the server returns per read.
    const data = await readAllPages<LastActivity>((from, to) => (supabase.rpc as any)('super_admin_users_last_activity').order('user_id').range(from, to), 1000);
    return Object.fromEntries(data.map(r => [r.user_id, r]));
  } });
  const live = useQuery({ queryKey: ['super-admin-users-live-pulse', ids.length], enabled: enabled && ids.length > 0, staleTime: 60000, placeholderData: prev => prev, queryFn: async () => {
    const scope = ids.slice(0, 400);
    const messages: Record<string, number> = {};
    const listings: Record<string, number> = {};
    const last: Record<string, LastAction> = {};
    // When each real action in the app happened (Rita in the app, a listing, a client), to count actions after the first login.
    const acts: Record<string, string[]> = {};
    const act = (id: string | null | undefined, at: string | null | undefined) => { if (id && at) (acts[id] ??= []).push(at); };
    const add = (map: Record<string, number>, id: string | null | undefined) => { if (id) map[id] = (map[id] ?? 0) + 1; };
    const seen = (id: string | null | undefined, kind: string, at: string | null | undefined) => { if (id && at && (!last[id] || at > last[id].at)) last[id] = { kind, at }; };
    const { data: sessions } = await supabase.from('rita_live_sessions').select('id,user_id,channel,created_at').in('user_id', scope);
    const owner = new Map(((sessions ?? []) as { id: string; user_id: string | null }[]).map(r => [r.id, r.user_id]));
    // The channel of each account's first conversation with Rita, to tell where the user came from.
    const firstChannel: Record<string, { channel: string; at: string }> = {};
    for (const r of (sessions ?? []) as { user_id: string | null; channel: string; created_at: string }[]) if (r.user_id && (!firstChannel[r.user_id] || r.created_at < firstChannel[r.user_id].at)) firstChannel[r.user_id] = { channel: r.channel, at: r.created_at };
    if (owner.size) {
      const { data: rows } = await supabase.from('rita_live_messages').select('session_id,role,channel,created_at').in('session_id', [...owner.keys()]).limit(20000);
      for (const r of (rows ?? []) as { session_id: string; role: string; channel: string | null; created_at: string }[]) {
        const id = owner.get(r.session_id);
        // Only what the user sent (typed, recorded, or an automatic reply from their phone): Rita's own messages never count as theirs.
        if (r.role === 'user') add(messages, id);
        if (r.role === 'user') seen(id, r.channel === 'whatsapp' ? 'whatsapp' : 'rita', r.created_at);
        if (r.role === 'user' && r.channel !== 'whatsapp') act(id, r.created_at);
      }
    }
    const { data: drawer } = await supabase.from('ai_drawer_history').select('user_id,role,created_at').in('user_id', scope).limit(20000);
    for (const r of (drawer ?? []) as { user_id: string; role: string; created_at: string }[]) { if (r.role === 'user') { add(messages, r.user_id); seen(r.user_id, 'rita', r.created_at); act(r.user_id, r.created_at); } }
    const list = scope.join(',');
    const { data: own } = await supabase.from('listings').select('workspace_owner_id,user_id,created_at').or(`workspace_owner_id.in.(${list}),user_id.in.(${list})`).limit(20000);
    for (const r of (own ?? []) as { workspace_owner_id: string | null; user_id: string | null; created_at: string | null }[]) { const id = r.workspace_owner_id ?? r.user_id; add(listings, id); seen(id, 'listing', r.created_at); act(id, r.created_at); }
    const { data: leads } = await supabase.from('leads').select('workspace_owner_id,created_at').in('workspace_owner_id', scope).order('created_at', { ascending: false }).limit(5000);
    for (const r of (leads ?? []) as { workspace_owner_id: string | null; created_at: string | null }[]) { seen(r.workspace_owner_id, 'lead', r.created_at); act(r.workspace_owner_id, r.created_at); }
    return { messages, listings, last, firstChannel, acts };
  } });
  // What each user already set up among the tools: signed documents, campaigns, group monitors, personal WhatsApp.
  const tools = useQuery({ queryKey: ['super-admin-users-tools', ids.length], enabled: enabled && ids.length > 0, staleTime: 300000, placeholderData: prev => prev, retry: false, queryFn: async () => {
    const { data, error } = await (supabase.rpc as any)('super_admin_users_tools', { _ids: ids });
    if (error) return null;
    return Object.fromEntries(((data ?? []) as UserTools[]).map(r => [r.user_id, r])) as Record<string, UserTools>;
  } });
  /** The newest real action (never a plain login) from either source. */
  const lastActionOf = (id: string): LastAction | null => {
    const rpc = lastActivity.data?.[id];
    const fromRpc = rpc && rpc.last_kind !== 'login' ? { kind: rpc.last_kind, at: rpc.last_at } : null;
    const fromLive = live.data?.last[id] ?? null;
    if (fromRpc && fromLive) return fromRpc.at >= fromLive.at ? fromRpc : fromLive;
    return fromRpc ?? fromLive;
  };
  return {
    lastActivity, live, lastActionOf,
    /** Everything a card's status depends on has arrived once: until then the cards would jump between tabs. */
    ready: !lastActivity.isLoading && !(live.isLoading && ids.length > 0),
    /** null until the summary function is deployed, so the next step skips what it cannot know. */
    toolsOf: (id: string): UserTools | null => tools.data?.[id] ?? (tools.data ? { user_id: id, docs: 0, campaigns: 0, monitors: 0, personal_wa: false } : null),
    messagesOf: (id: string) => live.data?.messages[id] ?? 0,
    /** Real actions in the app since a moment (the first login): listings, clients and messages to Rita in the app. */
    actionsSince: (id: string, since: string | null) => (live.data?.acts[id] ?? []).filter(at => !since || at >= since).length,
    liveListingsOf: (id: string) => live.data?.listings[id] ?? 0,
    signedInOf: (id: string) => lastActivity.data?.[id]?.last_sign_in_at ?? null,
    firstRitaChannelOf: (id: string) => live.data?.firstChannel[id] ?? null,
  };
}
