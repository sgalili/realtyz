import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ChevronDown, ThumbsDown, ThumbsUp } from 'lucide-react';
import { toast } from 'sonner';
import { supabase } from '@/integrations/supabase/client';
import { cn } from '@/lib/utils';
import { Input } from '@/components/ui/input';
import { FieldEditActions } from '@/components/ui/field-edit-actions';
import type { PropertySend } from '@/lib/propertySendHistory';

/** Every property sent to this client, newest first. */
export function useLeadPropertySends(leadId: string) {
  return useQuery({
    queryKey: ['lead-property-sends', leadId],
    enabled: !!leadId,
    staleTime: 30000,
    queryFn: async () => ((await (supabase as any).from('lead_property_sends').select('*').eq('lead_id', leadId).order('sent_at', { ascending: false }).limit(500)).data ?? []) as PropertySend[],
  });
}

/** What the client said about the property: saved on the card and used by the next search and the next message. */
function FeedbackNote({ send, onSaved }: { send: PropertySend; onSaved: () => void }) {
  const [value, setValue] = useState(send.response_note ?? '');
  const save = async () => {
    const { error } = await (supabase as any).from('lead_property_sends').update({ response_note: value.trim() || null }).eq('id', send.id);
    if (error) { toast.error('שמירת המשוב נכשלה'); return; }
    onSaved();
  };
  return <FieldEditActions className="mt-1" dirty={value.trim() !== (send.response_note ?? '').trim()} onSave={() => void save()} onCancel={() => setValue(send.response_note ?? '')}>
    <Input aria-label="מה לא התאים ללקוח" placeholder={send.response === 'rejected' ? 'מה לא התאים?' : 'מה הלקוח אמר?'} className="h-9 text-sm" value={value} onChange={e => setValue(e.target.value)} />
  </FieldEditActions>;
}

const when = (iso: string) => new Date(iso).toLocaleDateString('he-IL', { day: 'numeric', month: 'numeric', year: '2-digit' });

/** The client's history of sent properties: when each went out and how the client answered (interested or ruled out). */
export function SentPropertiesHistory({ leadId }: { leadId: string }) {
  const { data: sends = [] } = useLeadPropertySends(leadId);
  const [open, setOpen] = useState(false);
  const queryClient = useQueryClient();
  if (!sends.length) return null;
  const answer = async (send: PropertySend, response: PropertySend['response']) => {
    const next = send.response === response ? 'none' : response;
    const { error } = await (supabase as any).from('lead_property_sends').update({ response: next, responded_at: next === 'none' ? null : new Date().toISOString() }).eq('id', send.id);
    if (error) { toast.error('שמירת התגובה נכשלה'); return; }
    void queryClient.invalidateQueries({ queryKey: ['lead-property-sends', leadId] });
  };
  const rejected = sends.filter(s => s.response === 'rejected').length;
  return <div className="rounded-lg border border-border">
    <button type="button" aria-expanded={open} onClick={() => setOpen(v => !v)} className="flex w-full items-center justify-between gap-2 px-3 py-2 text-start text-sm font-bold">
      <span>נשלחו ללקוח ({sends.length.toLocaleString('he-IL')}){rejected ? <span className="font-normal text-muted-foreground"> · {rejected.toLocaleString('he-IL')} נפסלו</span> : null}</span>
      <ChevronDown className={cn('h-4 w-4 text-muted-foreground transition-transform', open && 'rotate-180')} />
    </button>
    {open && <ul className="divide-y divide-border border-t border-border">
      {sends.map(s => <li key={s.id} className={cn('flex items-center gap-2 px-3 py-2', s.response === 'rejected' && 'opacity-60')}>
        {s.snapshot?.photo ? <img src={s.snapshot.photo} alt="" className="h-10 w-12 shrink-0 rounded-sm object-cover" loading="lazy" /> : <span className="h-10 w-12 shrink-0 rounded-sm bg-muted" />}
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-medium">{s.snapshot?.title || s.snapshot?.address || 'נכס'}</span>
          <span className="block text-xs text-muted-foreground">נשלח {when(s.sent_at)}{s.snapshot?.price ? ` · ₪${Number(s.snapshot.price).toLocaleString('he-IL')}` : ''}{s.response === 'interested' ? ' · מעוניין' : s.response === 'rejected' ? ' · נפסל' : ''}</span>
          {s.response !== 'none' && <FeedbackNote send={s} onSaved={() => void queryClient.invalidateQueries({ queryKey: ['lead-property-sends', leadId] })} />}
        </span>
        <button type="button" aria-pressed={s.response === 'interested'} aria-label="הלקוח מעוניין" title="מעוניין" onClick={() => void answer(s, 'interested')}
          className={cn('inline-flex h-8 w-8 items-center justify-center rounded-full', s.response === 'interested' ? 'bg-success text-success-foreground' : 'text-muted-foreground hover:bg-muted')}><ThumbsUp className="h-4 w-4" /></button>
        <button type="button" aria-pressed={s.response === 'rejected'} aria-label="הלקוח פסל" title="פסל" onClick={() => void answer(s, 'rejected')}
          className={cn('inline-flex h-8 w-8 items-center justify-center rounded-full', s.response === 'rejected' ? 'bg-destructive text-destructive-foreground' : 'text-muted-foreground hover:bg-muted')}><ThumbsDown className="h-4 w-4" /></button>
      </li>)}
    </ul>}
  </div>;
}
