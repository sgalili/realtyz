import { useQuery } from '@tanstack/react-query';
import { Checkbox } from '@/components/ui/checkbox';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Button } from '@/components/ui/button';
import { ChevronDown } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { useActiveWorkspaceOwnerId } from '@/hooks/useWorkspace';
import { useAuth } from '@/hooks/useAuth';

type Row = { id: string; name: string };

/** Leads in this workspace who wrote on WhatsApp within the last 24 hours (Meta's open service window). */
export function ActiveConversationRecipients({ account, value, onChange }: { account: 'official' | 'personal'; value: string[]; onChange: (ids: string[]) => void }) {
  const ownerId = useActiveWorkspaceOwnerId();
  const { user } = useAuth();
  const list = useQuery({
    queryKey: ['wa-active-conversations', account, ownerId, user?.id],
    enabled: !!ownerId && !!user,
    staleTime: 60_000,
    queryFn: async (): Promise<Row[]> => {
      const since = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
      const { data: messages, error } = await supabase.from('messages').select('lead_id').eq('platform', 'whatsapp').eq('sender_type', 'voter').gte('created_at', since).not('lead_id', 'is', null).order('created_at', { ascending: false }).limit(1000);
      if (error) throw error;
      const ids = [...new Set((messages ?? []).map(row => row.lead_id).filter((id): id is string => !!id))].slice(0, 500);
      if (!ids.length) return [];
      const { data: leads, error: leadError } = await supabase.from('leads').select('id,full_name,phone_number').eq('workspace_owner_id', ownerId ?? '').in('id', ids);
      if (leadError) throw leadError;
      return (leads ?? []).map(lead => ({ id: lead.id, name: lead.full_name || lead.phone_number || 'ליד' }));
    },
  });
  const rows = list.data ?? [];
  const all = rows.length > 0 && rows.every(row => value.includes(row.id));
  const some = value.length > 0 && !all;
  return <Popover>
    <PopoverTrigger asChild><Button type="button" variant="outline" className="h-11 w-full justify-between text-[17px] font-bold" aria-label="נמענים בשיחה פעילה"><span className="min-w-0 truncate">נמענים בשיחה פעילה{value.length > 0 && <span className="ms-1 tabular-nums">({value.length})</span>}</span><ChevronDown className="h-4 w-4 shrink-0 opacity-60" /></Button></PopoverTrigger>
    <PopoverContent dir="rtl" align="start" className="w-[var(--radix-popover-trigger-width)] p-2">
      {list.isPending && <p role="status" className="p-2 text-[15px] text-muted-foreground">טוען…</p>}
      {list.isError && <p role="alert" className="p-2 text-[15px] text-destructive">לא ניתן לטעון שיחות פעילות כרגע</p>}
      {list.isSuccess && rows.length === 0 && <p className="p-2 text-[15px] text-muted-foreground">אין נמענים עם שיחה פעילה ב-24 השעות האחרונות</p>}
      {rows.length > 0 && <>
        <label className="flex items-center gap-3 border-b border-border p-2 text-[15px] font-bold"><Checkbox checked={all ? true : some ? 'indeterminate' : false} onCheckedChange={checked => onChange(checked === true ? rows.map(row => row.id) : [])} />בחירת הכול</label>
        <div className="max-h-64 overflow-y-auto">{rows.map(row => <label key={row.id} className="flex min-w-0 items-center gap-3 p-2 text-[15px]"><Checkbox checked={value.includes(row.id)} onCheckedChange={checked => onChange(checked === true ? [...new Set([...value, row.id])] : value.filter(id => id !== row.id))} /><span className="min-w-0 flex-1 truncate">{row.name}</span></label>)}</div>
      </>}
    </PopoverContent>
  </Popover>;
}
