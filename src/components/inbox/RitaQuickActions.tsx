import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowUpRight, CalendarClock, Check, Home, Loader2, Send } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { toast } from 'sonner';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from '@/components/ui/dialog';

export function RitaQuickActions({ interaction, kind, target }: { interaction: string; kind: 'lead' | 'peer' | 'group'; target: string }) {
  const queryClient = useQueryClient();
  const [running, setRunning] = useState<string | null>(null);
  const [confirmation, setConfirmation] = useState<{ id: string; name: string; content: string; phone: string } | null>(null);
  const actions = useQuery({ queryKey: ['rita-actions', interaction], queryFn: async () => {
    const { data, error } = await supabase.from('rita_conversation_actions').select('id,kind,label,status,result,payload').eq('interaction_id', interaction).order('created_at');
    if (error) throw error;
    return data;
  } });
  const execute = async (id: string, approvedContent?: string, approvedPhone?: string) => {
    if (running) return;
    setRunning(id);
    try {
      const { data, error } = await supabase.functions.invoke('rita-conversation', { body: { kind, target, action: 'reply', interaction_id: interaction, execute_action_id: id, ...(approvedContent ? { whatsapp_approval: { target, content: approvedContent, phone: approvedPhone } } : {}) } });
      if (error) {
        const detail = 'context' in error && error.context instanceof Response ? await error.context.json().catch(() => ({})) : {};
        throw new Error(detail.error ?? 'הפעולה לא הושלמה');
      }
      if (!data?.success) throw new Error('הפעולה לא הושלמה');
      toast.success(data.message);
      await Promise.all(['rita-conversations', 'chat-messages', 'inbox-leads', 'last-messages', 'command-center-tasks', 'deal-room-leads'].map(key => queryClient.invalidateQueries({ queryKey: [key] })));
    } catch (error) { toast.error(error instanceof Error ? error.message : 'הפעולה נכשלה'); }
    finally { setRunning(null); await actions.refetch(); }
  };
  const prepare = async (id: string) => {
    const action = actions.data?.find(row => row.id === id);
    if (!action) return;
    if (kind !== 'lead' || !['send_message', 'send_property'].includes(action.kind)) { await execute(id); return; }
    const payload = action.payload && typeof action.payload === 'object' && !Array.isArray(action.payload) ? action.payload : {};
    const lead = await supabase.from('leads').select('full_name,phone_number').eq('id', target).maybeSingle();
    if (lead.error || !lead.data) { toast.error('לא ניתן לאמת את הנמען'); return; }
    let content = typeof payload['content'] === 'string' ? payload['content'] : '';
    if (action.kind === 'send_property') {
      const listing = await supabase.from('listings').select('id,property_title,address,city,asking_price,slug').eq('id', String(payload['listing_id'] ?? '')).maybeSingle();
      if (listing.error || !listing.data) { toast.error('לא ניתן להכין את תוכן הנכס'); return; }
      const row = listing.data;
      content = [row.property_title, [row.address, row.city].filter(Boolean).join(', '), row.asking_price ? `${Number(row.asking_price).toLocaleString('he-IL')} ₪` : '', `https://toraff.co.il/p/${row.slug || row.id}`].filter(Boolean).join('\n');
    }
    if (!content.trim() || !lead.data.phone_number) { toast.error('חסר תוכן מלא או מספר לאישור'); return; }
    setConfirmation({ id, name: `${lead.data.full_name ?? ''} ${lead.data.phone_number}`.trim(), content, phone: lead.data.phone_number });
  };
  return <><div className="flex flex-wrap gap-2">
    {actions.data?.map(action => {
      const Icon = action.kind === 'schedule_followup' ? CalendarClock : action.kind === 'send_property' ? Home : action.kind === 'advance_lead' ? ArrowUpRight : Send;
      const result = action.result && typeof action.result === 'object' && !Array.isArray(action.result) ? action.result : null;
      return <Button key={action.id} size="sm" variant="outline" className="gap-2" disabled={!!running || action.status !== 'pending'} onClick={() => void prepare(action.id)} title={typeof result?.message === 'string' ? result.message : action.label}>
        {running === action.id || action.status === 'running' ? <Loader2 className="h-4 w-4 animate-spin" /> : action.status === 'completed' ? <Check className="h-4 w-4" /> : <Icon className="h-4 w-4" />}
        {action.label}{action.status === 'failed' ? ' · לא הושלם' : ''}
      </Button>;
    })}
  </div><Dialog open={!!confirmation} onOpenChange={open => { if (!open) setConfirmation(null); }}><DialogContent dir="rtl" onOpenAutoFocus={event => event.preventDefault()}><DialogHeader><DialogTitle>אישור שליחת וואטסאפ</DialogTitle><DialogDescription>האם התכוונת שריטה תשלח עכשיו הודעת וואטסאפ אל {confirmation?.name}?</DialogDescription></DialogHeader><p className="max-h-72 overflow-y-auto whitespace-pre-wrap break-words">{confirmation?.content}</p><DialogFooter className="flex-row justify-between"><Button variant="outline" onClick={() => setConfirmation(null)}>ביטול</Button><Button variant="destructive" disabled={!!running} onClick={() => { const approved = confirmation; if (!approved) return; setConfirmation(null); void execute(approved.id, approved.content, approved.phone); }}>כן, לשלוח את ההודעה הזו</Button></DialogFooter></DialogContent></Dialog></>;
}