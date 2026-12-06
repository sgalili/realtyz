import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Save } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { useAuth } from '@/hooks/useAuth';
import { useActiveWorkspaceOwnerId } from '@/hooks/useWorkspace';
import { supabase } from '@/integrations/supabase/client';
import { campaignNameFromContent } from '@/lib/whatsappCampaignOptions';
import type { WaTemplateSelection } from '@/components/whatsapp/WaTemplatePicker';
type Draft = { id: string; name: string; body: string; template: WaTemplateSelection };
export function WhatsAppOfficialHistory({ body, template, onRestore }: { body: string; template: WaTemplateSelection | null; onRestore: (value: WaTemplateSelection) => void }) {
  const workspace = useActiveWorkspaceOwnerId(); const { user } = useAuth();
  const [drafts, setDrafts] = useState<Draft[]>([]); const [opened, setOpened] = useState<{ name: string; body: string; status: string } | null>(null);
  const storage = `toraff-official-wa-drafts:${user?.id}:${workspace}`;
  useEffect(() => { setDrafts([]); try { const rows: unknown = JSON.parse(sessionStorage.getItem(storage) ?? '[]'); if (Array.isArray(rows)) setDrafts(rows.filter((row): row is Draft => row && typeof row.id === 'string' && typeof row.name === 'string' && typeof row.body === 'string' && row.template && typeof row.template.name === 'string' && typeof row.template.language === 'string' && Array.isArray(row.template.body_params) && row.template.body_params.every((param: unknown) => typeof param === 'string')).slice(0, 50)); } catch { /* private-mode storage is optional */ } }, [storage]);
  const history = useQuery({ queryKey: ['official-wa-message-history', workspace, user?.id], enabled: !!workspace && !!user, staleTime: 30000, queryFn: async () => { const { data, error } = await supabase.from('campaign_logs').select('id,campaign_name,message_body,status').eq('workspace_owner_id', workspace ?? '').eq('channel', 'whatsapp').order('created_at', { ascending: false }).limit(100); if (error) throw error; const seen = new Set<string>(); return (data ?? []).filter(row => { const key = `${row.campaign_name}|${row.message_body}`; if (seen.has(key)) return false; seen.add(key); return true; }); } });
  return <><div className="flex gap-2"><Select value="" onValueChange={id => { const draft = drafts.find(row => row.id === id); if (draft) { onRestore(draft.template); return; } const row = history.data?.find(item => item.id === id); if (row) setOpened({ name: row.campaign_name, body: row.message_body ?? '', status: row.status }); }}><SelectTrigger className="min-w-0 flex-1 font-bold"><SelectValue placeholder="הודעות שנשלחו וטיוטות" /></SelectTrigger><SelectContent dir="rtl">{drafts.map(row => <SelectItem key={row.id} value={row.id}>טיוטה · {row.name}</SelectItem>)}{history.data?.map(row => <SelectItem key={row.id} value={row.id}>{row.campaign_name}</SelectItem>)}</SelectContent></Select><Button variant="outline" size="icon" title="שמירת טיוטה" aria-label="שמירת טיוטה" disabled={!body || !template} onClick={() => { if (!template || !body) return; const rows = [{ id: `draft:${crypto.randomUUID()}`, name: campaignNameFromContent(body), body, template }, ...drafts].slice(0,50); setDrafts(rows); try { sessionStorage.setItem(storage, JSON.stringify(rows)); } catch { /* retain in-memory draft */ } }}><Save className="h-4 w-4" /></Button></div>
    {history.isError && <p role="alert" className="text-sm text-destructive">לא ניתן לטעון הודעות שנשלחו כרגע</p>}
    <Dialog open={!!opened} onOpenChange={open => { if (!open) setOpened(null); }}><DialogContent dir="rtl"><DialogHeader><DialogTitle>{opened?.name}</DialogTitle><DialogDescription>{opened?.status === 'sent' ? 'התקבלה אצל הספק; אין בכך אישור מסירה' : opened?.status === 'failed' ? 'השליחה נכשלה' : 'בתור או בבדיקה'}</DialogDescription></DialogHeader><p className="whitespace-pre-wrap text-sm">{opened?.body}</p></DialogContent></Dialog>
  </>;
}
