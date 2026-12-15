import { useState } from 'react';
import { useServerFn } from '@tanstack/react-start';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { approveCampaignReply, dismissCampaignReply, listCampaignReplies } from '@/lib/campaignReplies.functions';

/** Rita's drafts after a campaign reply: edit, send or drop, right inside the chat. */
/** batch narrows the list to one flow, e.g. a client scan shows only its own draft and never a campaign draft of the same chat. */
export function CampaignReplyDrafts({ instance, chat, batch }: { instance: string; chat: string; batch?: string }) {
  const read = useServerFn(listCampaignReplies); const approve = useServerFn(approveCampaignReply); const dismiss = useServerFn(dismissCampaignReply);
  const client = useQueryClient();
  const key = ['campaign-replies', instance, chat];
  const replies = useQuery({ queryKey: key, queryFn: () => read({ data: { instance, chat } }), refetchInterval: 5000, retry: false });
  const [edits, setEdits] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const rows = (replies.data ?? []).filter(row => !batch || (row as { batch?: string | null }).batch === batch);
  const drafts = rows.filter(row => row.status === 'draft' && row.reply);
  const uncertain = rows.filter(row => row.status === 'uncertain');
  if (!drafts.length && !uncertain.length) return null;
  async function run(id: string, action: () => Promise<unknown>, done: string) {
    setBusy(id);
    try { await action(); toast.success(done); await client.invalidateQueries({ queryKey: key }); }
    catch (error) { toast.error(error instanceof Error ? error.message : 'הפעולה נכשלה'); }
    finally { setBusy(null); }
  }
  return <div className="space-y-2">
    {uncertain.map(row => <p key={row.id} role="alert" className="rounded-md border border-amber-300 bg-amber-50 p-2 text-sm text-amber-900">{row.last_error ?? 'תוצאת השליחה לא ודאית. יש לבדוק בטלפון'}</p>)}
    {drafts.map(row => {
      const text = edits[row.id] ?? row.reply ?? '';
      return <section key={row.id} aria-label="טיוטת תשובה לאישור" className="space-y-2 rounded-lg border border-orange-300 bg-orange-50/60 p-3">
        <p className="text-xs font-semibold text-orange-700">{row.identity === 'rita' ? 'טיוטה של ריטה לאישור' : 'טיוטה בשמך לאישור'}</p>
        <Textarea aria-label="תוכן התשובה" value={text} onChange={event => setEdits(current => ({ ...current, [row.id]: event.target.value }))} className="min-h-20 bg-background text-sm" />
        <div className="flex items-center justify-between gap-2">
          <Button type="button" variant="success" size="sm" disabled={busy === row.id || !text.trim()} onClick={() => void run(row.id, () => approve({ data: { id: row.id, text: text.trim() } }), 'התשובה נשלחה')}>שליחה</Button>
          <Button type="button" variant="ghost" size="sm" disabled={busy === row.id} onClick={() => void run(row.id, () => dismiss({ data: { id: row.id } }), 'הטיוטה בוטלה')}>ביטול</Button>
        </div>
      </section>;
    })}
  </div>;
}
