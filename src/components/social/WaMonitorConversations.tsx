import { usePublicWorkspace } from '@/components/demo/PublicWorkspaceProvider';
import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useServerFn } from '@tanstack/react-start';
import { useActiveWorkspaceOwnerId } from '@/hooks/useWorkspace';
import { readWaMonitorConversations, actOnWaMonitorConversation } from '@/lib/waMonitorConversation.functions';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { Checkbox } from '@/components/ui/checkbox';
import { Send } from 'lucide-react';
import { toast } from 'sonner';
export function WaMonitorConversations({ paused }: { paused: boolean }) {
  const workspace = useActiveWorkspaceOwnerId();
  const read = useServerFn(readWaMonitorConversations);
  const act = useServerFn(actOnWaMonitorConversation);
  const qc = useQueryClient();
  const demo = usePublicWorkspace();
  const query = useQuery({ queryKey: ['wa-monitor-conversations', workspace], enabled: !!workspace, refetchInterval: 10000, queryFn: () => { if (!workspace) throw new Error('אין סביבת עבודה'); if (demo) return Promise.resolve({ conversations: [] } as never); return read({ data: { workspace } }); } });
  const [busy, setBusy] = useState(false);
  async function action(id: string, input: { action: 'close' | 'mode' | 'send'; mode?: 'manual' | 'copilot'; turn?: string; text?: string; confirmed?: boolean }) {
    if (!workspace) return;
    setBusy(true);
    try { await act({ data: { workspace, id, ...input } }); await qc.invalidateQueries({ queryKey: ['wa-monitor-conversations', workspace] }); }
    catch (error) { toast.error(error instanceof Error ? error.message : 'הפעולה נכשלה'); }
    finally { setBusy(false); }
  }
  if (!query.data?.conversations.length) return query.isError ? <p role="alert" className="text-destructive">לא ניתן לטעון את שיחות ההמשך</p> : null;
  return <section className="space-y-4"><h2 className="text-lg font-semibold">שיחות המשך</h2>{query.data.conversations.map(c => <article key={c.id} className="space-y-3 rounded-lg border border-border p-4"><div className="flex items-center justify-between gap-2"><span dir="ltr" className="font-semibold">{c.sender_chat_id.replace('@c.us', '').replace(/^972/, '0')}</span><span className="text-sm text-muted-foreground">{c.status === 'closed' ? 'השיחה הסתיימה' : c.mode === 'autopilot' ? 'טייס אוטומטי עד סיום השיחה' : c.mode === 'copilot' ? 'טיוטות לאישור' : 'מענה בשמי'}</span></div>{c.status === 'active' && <div className="flex flex-wrap gap-2"><Button variant="outline" disabled={busy} onClick={() => void action(c.id, { action: 'close' })}>סיום השיחה</Button><Button variant="ghost" disabled={busy || paused} onClick={() => void action(c.id, { action: 'mode', mode: 'copilot' })}>חצי אוטומט</Button><Button variant="ghost" disabled={busy} onClick={() => void action(c.id, { action: 'mode', mode: 'manual' })}>מענה בשמי</Button></div>}{c.last_error && <p role="alert" className="text-sm text-destructive">{c.last_error}</p>}{query.data.turns.filter(t => t.conversation_id === c.id).map(t => <div key={t.id} className="space-y-2 border-s-2 border-border ps-3"><p className="whitespace-pre-wrap text-sm">{t.content}</p>{t.status === 'sent' && <p className="whitespace-pre-wrap text-sm text-muted-foreground">{t.reply}</p>}{t.status === 'uncertain' && <p className="text-sm text-destructive">השליחה לא אומתה. אין לשלוח שוב לפני בדיקה</p>}{c.status === 'active' && ['received', 'draft'].includes(t.status) && <TurnReply key={`${t.id}:${t.reply}`} initial={t.reply ?? ''} disabled={busy || paused} onSend={text => void action(c.id, { action: 'send', turn: t.id, text, confirmed: true })} />}</div>)}</article>)}</section>;
}
function TurnReply({ initial, disabled, onSend }: { initial: string; disabled: boolean; onSend: (text: string) => void }) {
  const [text, setText] = useState(initial);
  const [approved, setApproved] = useState(false);
  return <div dir="rtl" className="space-y-2"><Textarea aria-label="תשובה לשיחת המשך" value={text} onChange={e => { setText(e.target.value); setApproved(false); }} /><label className="flex items-center gap-2 text-sm"><Checkbox checked={approved} onCheckedChange={v => setApproved(v === true)} />אני מאשר את התשובה המוצגת</label><Button variant="success" disabled={disabled || !approved || !text.trim()} onClick={() => onSend(text.trim())}><Send />אשר ושלח</Button></div>;
}
