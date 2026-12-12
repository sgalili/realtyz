import { useQuery } from '@tanstack/react-query';
import { useAuth } from '@/hooks/useAuth';
import { supabase } from '@/integrations/supabase/client';
import { useSearchParams } from '@/lib/router-compat';
import { Button } from '@/components/ui/button';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Users, MessageCircle } from 'lucide-react';
import { ChatHeaderActions } from './ChatHeaderActions';
import { CommunityPeerActions } from './CommunityPeerActions';
import { ChatFavoriteButton } from './ChatFavoriteButton';
import { chatPreviewTime } from '@/lib/chatPreviewTime';
import { useCommunityConversationSettings } from '@/hooks/useCommunityConversationSettings';

/** Only existing participant-authorized conversations, never the member directory. */
export function CommunityChatThreads({ search, onSelect }: { search: string; onSelect: () => void }) {
  const { user } = useAuth();
  const [, setParams] = useSearchParams();
  const peerSettings = useCommunityConversationSettings('peer');
  const groupSettings = useCommunityConversationSettings('group');
  const threads = useQuery({ queryKey: ['community-threads', user?.id], enabled: !!user, refetchInterval: 15000, queryFn: async () => { const { data, error } = await supabase.rpc('community_chat_threads'); if (error) throw error; return data; } });
  const contacts = useQuery({ queryKey: ['community-contacts', user?.id, ''], enabled: !!user, queryFn: async () => { const { data, error } = await supabase.rpc('community_chat_contacts', { _search: '' }); if (error) throw error; return data; } });
  const groups = useQuery({ queryKey: ['community-groups', user?.id], enabled: !!user, refetchInterval: 15000, queryFn: async () => { const { data, error } = await supabase.rpc('community_joined_groups'); if (error) throw error; return data; } });
  const messages = useQuery({ queryKey: ['community-group-previews', user?.id], enabled: !!user, refetchInterval: 15000, queryFn: async () => { const { data, error } = await supabase.from('community_group_messages').select('*').order('created_at', { ascending: false }).limit(200); if (error) throw error; return data; } });
  const open = (kind: 'community' | 'group', id: string) => { onSelect(); setParams(current => { const next = new URLSearchParams(current); for (const key of ['chat', 'lead', 'waChat', 'instance', 'community', 'group']) next.delete(key); next.set('section', 'leads'); next.set(kind, id); return next; }, { replace: true }); };
  return <>
    {threads.data?.filter(row => { const contact = contacts.data?.find(value => value.id === row.peer_id); return !peerSettings.hidden(row.peer_id, row.created_at) && (!search || (contact?.full_name ?? '').includes(search) || row.content.includes(search)); }).map(row => { const contact = contacts.data?.find(value => value.id === row.peer_id); return <div key={row.peer_id} className="relative border-b border-border/30">
      <Button variant="ghost" data-chat-preview className="h-auto min-h-20 w-full justify-start gap-3 rounded-none py-3 pl-14 pr-3 text-right font-normal" onClick={() => open('community', row.peer_id)}><Avatar className="h-10 w-10 shrink-0"><AvatarImage src={contact?.avatar_url ?? undefined} /><AvatarFallback><MessageCircle className="h-5 w-5" /></AvatarFallback></Avatar><span className="min-w-0 flex-1"><span className="flex items-center justify-between gap-2"><span data-chat-title className="truncate">{contact?.full_name ?? 'שיחה'}</span><span data-chat-timestamp className="shrink-0 whitespace-nowrap text-[10px] text-muted-foreground">{chatPreviewTime(row.created_at)}</span></span><span data-chat-preview-text className="block truncate text-muted-foreground">{row.content}</span></span></Button>
      <div className="absolute left-1 top-1"><ChatHeaderActions label="פעולות כרטיס"><CommunityPeerActions id={row.peer_id} name={contact?.full_name ?? null} onHide={() => undefined} /></ChatHeaderActions></div>
    </div>; })}
    {groups.data?.filter(group => !groupSettings.hidden(group.id, messages.data?.find(row => row.group_id === group.id)?.created_at) && (!search || group.name.includes(search))).map(group => { const latest = messages.data?.find(row => row.group_id === group.id); return <div key={group.id} className="relative border-b border-border/30">
      <Button variant="ghost" data-chat-preview className="h-auto min-h-20 w-full justify-start gap-3 rounded-none py-3 pl-14 pr-3 text-right font-normal" onClick={() => open('group', group.id)}><Avatar className="h-10 w-10 shrink-0"><AvatarFallback><Users className="h-5 w-5" /></AvatarFallback></Avatar><span className="min-w-0 flex-1"><span className="flex items-center justify-between gap-2"><span data-chat-title className="truncate">{group.name}</span><span data-chat-timestamp className="shrink-0 whitespace-nowrap text-[10px] text-muted-foreground">{chatPreviewTime(latest?.created_at)}</span></span><span data-chat-preview-text className="block truncate text-muted-foreground">{latest?.content ?? group.description}</span></span></Button>
      <div className="absolute left-1 top-1"><ChatHeaderActions label="פעולות כרטיס"><Button variant="ghost" onClick={() => open('group', group.id)}><MessageCircle className="h-5 w-5" />פתיחת שיחה</Button><ChatFavoriteButton label kind="group" id={group.id} /></ChatHeaderActions></div>
    </div>; })}
  </>;
}