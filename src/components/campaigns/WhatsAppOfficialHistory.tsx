import { useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useServerFn } from '@tanstack/react-start';
import { Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '@/components/ui/alert-dialog';
import { Button } from '@/components/ui/button';
import { useAuth } from '@/hooks/useAuth';
import { useActiveWorkspaceOwnerId } from '@/hooks/useWorkspace';
import { supabase } from '@/integrations/supabase/client';
import { campaignNameFromContent } from '@/lib/whatsappCampaignOptions';
import { deleteOfficialSentItems } from '@/lib/sentItems.functions';
import { canDeleteOfficialSentStatus } from '@/lib/sentItemsPolicy';
import type { WaTemplateSelection } from '@/components/whatsapp/WaTemplatePicker';

type Draft = { id: string; name: string; body: string; template: WaTemplateSelection };
type SentRow = { id: string; ids: string[]; campaign_name: string; message_body: string | null; status: string };

export function WhatsAppOfficialHistory({ body, template, onRestore }: { body: string; template: WaTemplateSelection | null; onRestore: (value: WaTemplateSelection) => void }) {
  const workspace = useActiveWorkspaceOwnerId();
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const remove = useServerFn(deleteOfficialSentItems);
  const [drafts, setDrafts] = useState<Draft[]>([]);
  const [opened, setOpened] = useState<SentRow | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const storage = `toraff-official-wa-drafts:${user?.id}:${workspace}`;

  useEffect(() => {
    setDrafts([]);
    try {
      const rows: unknown = JSON.parse(sessionStorage.getItem(storage) ?? '[]');
      if (Array.isArray(rows)) setDrafts(rows.filter((row): row is Draft => row && typeof row.id === 'string' && typeof row.name === 'string' && typeof row.body === 'string' && row.template && typeof row.template.name === 'string' && typeof row.template.language === 'string' && Array.isArray(row.template.body_params) && row.template.body_params.every((param: unknown) => typeof param === 'string')).slice(0, 50));
    } catch { /* private-mode storage is optional */ }
  }, [storage]);

  const historyKey = ['official-wa-message-history', workspace, user?.id];
  const history = useQuery({
    queryKey: historyKey,
    enabled: !!workspace && !!user,
    staleTime: 30000,
    queryFn: async (): Promise<SentRow[]> => {
      const { data, error } = await supabase.from('campaign_logs').select('id,campaign_name,message_body,status').eq('workspace_owner_id', workspace ?? '').eq('channel', 'whatsapp').order('created_at', { ascending: false }).limit(100);
      if (error) throw error;
      const grouped = new Map<string, SentRow>();
      for (const row of data ?? []) {
        const key = `${row.campaign_name}|${row.message_body}`;
        const existing = grouped.get(key);
        if (existing) existing.ids.push(row.id);
        else grouped.set(key, { ...row, ids: [row.id] });
      }
      return [...grouped.values()];
    },
  });

  async function deleteOpened() {
    if (!opened || !workspace || deleting) return;
    setDeleting(true);
    try {
      await remove({ data: { workspace, ids: opened.ids } });
      await queryClient.invalidateQueries({ queryKey: historyKey });
      setOpened(null); setConfirmDelete(false);
      toast.success(opened.ids.length > 1 ? `${opened.ids.length} רשומות נמחקו לצמיתות` : 'ההודעה נמחקה לצמיתות');
    } catch (error) { toast.error(error instanceof Error ? error.message : 'המחיקה נכשלה'); }
    finally { setDeleting(false); }
  }

  return <>
    <div className="flex gap-2"><Select value="" onValueChange={id => {
      if (id === '__save') {
        if (!template || !body) return;
        const rows = [{ id: `draft:${crypto.randomUUID()}`, name: campaignNameFromContent(body), body, template }, ...drafts].slice(0, 50);
        setDrafts(rows);
        try { sessionStorage.setItem(storage, JSON.stringify(rows)); } catch { /* retain scoped in-memory draft */ }
        return;
      }
      const draft = drafts.find(row => row.id === id);
      if (draft) { onRestore(draft.template); return; }
      const row = history.data?.find(item => item.id === id);
      if (row) setOpened(row);
    }}><SelectTrigger className="min-w-0 flex-1 font-bold"><SelectValue placeholder="הודעות שנשלחו וטיוטות" /></SelectTrigger><SelectContent dir="rtl">{drafts.map(row => <SelectItem key={row.id} value={row.id}>טיוטה · {row.name}</SelectItem>)}{history.data?.map(row => <SelectItem key={row.id} value={row.id}>{row.campaign_name}</SelectItem>)}{body && template && <SelectItem value="__save">שמירת טיוטה</SelectItem>}</SelectContent></Select></div>
    {history.isError && <p role="alert" className="text-sm text-destructive">לא ניתן לטעון הודעות שנשלחו כרגע</p>}
    {!confirmDelete && <Dialog open={!!opened} onOpenChange={open => { if (!open && !deleting) { setOpened(null); setConfirmDelete(false); } }}><DialogContent dir="rtl"><DialogHeader><DialogTitle>{opened?.campaign_name}</DialogTitle><DialogDescription>{opened?.status === 'sent' ? 'התקבלה אצל הספק; אין בכך אישור מסירה' : opened?.status === 'failed' ? 'השליחה נכשלה' : 'בתור או בבדיקה'}</DialogDescription></DialogHeader><p className="whitespace-pre-wrap text-sm">{opened?.message_body}</p>{opened && canDeleteOfficialSentStatus(opened.status) && <div className="flex justify-start border-t border-border pt-3"><Button type="button" variant="destructive" className="gap-2" onClick={() => setConfirmDelete(true)}><Trash2 className="h-4 w-4" />מחיקה לצמיתות</Button></div>}</DialogContent></Dialog>}
    <AlertDialog open={confirmDelete} onOpenChange={open => { if (!deleting) setConfirmDelete(open); }}><AlertDialogContent dir="rtl"><AlertDialogHeader><AlertDialogTitle>מחיקה לצמיתות מההיסטוריה</AlertDialogTitle><AlertDialogDescription>{opened?.ids.length === 1 ? 'הרשומה תוסר לצמיתות מהרשימה ומהמונה. אי אפשר לשחזר אותה.' : `${opened?.ids.length ?? 0} רשומות זהות שמיוצגות בפריט הזה יימחקו לצמיתות. אי אפשר לשחזר אותן.`}</AlertDialogDescription></AlertDialogHeader><AlertDialogFooter className="flex-row justify-between"><AlertDialogCancel className="mt-0" disabled={deleting}>ביטול</AlertDialogCancel><AlertDialogAction className="bg-destructive text-destructive-foreground hover:bg-destructive/90" disabled={deleting} onClick={event => { event.preventDefault(); void deleteOpened(); }}>{deleting ? 'מוחק…' : 'מחיקה לצמיתות'}</AlertDialogAction></AlertDialogFooter></AlertDialogContent></AlertDialog>
  </>;
}
