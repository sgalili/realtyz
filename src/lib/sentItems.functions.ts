import { createServerFn } from '@tanstack/react-start';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';
import { z } from 'zod';
import { canDeleteOfficialSentStatus, canDeletePersonalSentStatus, canDeleteSentDocument, ownedClosingDocPaths } from './sentItemsPolicy';

const idsSchema = z.object({ workspace: z.string().uuid(), ids: z.array(z.string().uuid()).min(1).max(100) });
type AuthContext = { supabase: any; userId: string };

async function assertWorkspace(context: AuthContext, workspace: string) {
  const [{ data: active, error: activeError }, { data: allowed, error: accessError }] = await Promise.all([
    context.supabase.rpc('current_workspace_owner'),
    context.supabase.rpc('ws_current_access', { _ws: workspace }),
  ]);
  if (activeError || accessError || !allowed || active !== workspace) throw new Error('אין הרשאה למחוק פריטים בסביבת העבודה הזו');
}

function exactIds(ids: string[]) {
  return [...new Set(ids)];
}

export const deleteOfficialSentItems = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).inputValidator((input: unknown) => idsSchema.parse(input)).handler(async ({ data, context }) => {
  await assertWorkspace(context, data.workspace);
  const ids = exactIds(data.ids);
  const { data: rows, error } = await context.supabase.from('campaign_logs').select('id,status').eq('workspace_owner_id', data.workspace).eq('channel', 'whatsapp').in('id', ids);
  if (error) throw new Error('בדיקת ההודעות למחיקה נכשלה');
  if ((rows ?? []).length !== ids.length || !(rows ?? []).every((row: { status: string }) => canDeleteOfficialSentStatus(row.status))) throw new Error('אפשר למחוק רק הודעות שהסתיימו או נכשלו');
  const { data: deleted, error: deleteError } = await context.supabase.from('campaign_logs').delete().eq('workspace_owner_id', data.workspace).eq('channel', 'whatsapp').in('id', ids).select('id');
  if (deleteError || (deleted ?? []).length !== ids.length) throw new Error('מחיקת ההודעות נכשלה');
  return { deleted: ids.length };
});

export const deletePersonalSentItems = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).inputValidator((input: unknown) => idsSchema.parse(input)).handler(async ({ data, context }) => {
  await assertWorkspace(context, data.workspace);
  if (data.workspace !== context.userId) throw new Error('אפשר למחוק רק היסטוריה אישית של החשבון שלך');
  const ids = exactIds(data.ids);
  const { data: rows, error } = await context.supabase.from('campaign_activity_queue').select('id,status').eq('workspace_owner_id', data.workspace).eq('created_by', context.userId).not('wa_instance_id', 'is', null).in('id', ids);
  if (error) throw new Error('בדיקת ההודעות למחיקה נכשלה');
  if ((rows ?? []).length !== ids.length || !(rows ?? []).every((row: { status: string }) => canDeletePersonalSentStatus(row.status))) throw new Error('אפשר למחוק רק הודעות שהסתיימו, נכשלו או בוטלו');
  const { data: deleted, error: deleteError } = await context.supabase.from('campaign_activity_queue').delete().eq('workspace_owner_id', data.workspace).eq('created_by', context.userId).in('id', ids).select('id');
  if (deleteError || (deleted ?? []).length !== ids.length) throw new Error('מחיקת ההודעות נכשלה');
  return { deleted: ids.length };
});

export const deleteSentClosingDocuments = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).inputValidator((input: unknown) => idsSchema.parse(input)).handler(async ({ data, context }) => {
  await assertWorkspace(context, data.workspace);
  const ids = exactIds(data.ids);
  const { data: rows, error } = await context.supabase.from('closing_documents').select('id,status,sent_at').eq('workspace_owner_id', data.workspace).in('id', ids);
  if (error) throw new Error('בדיקת המסמכים למחיקה נכשלה');
  if ((rows ?? []).length !== ids.length || !(rows ?? []).every(canDeleteSentDocument)) throw new Error('אפשר למחוק רק מסמכים שנשלחו בפועל');
  const { data: deleted, error: deleteError } = await context.supabase.from('closing_documents').delete().eq('workspace_owner_id', data.workspace).in('id', ids).select('id,user_id,pdf_path,signed_pdf_path');
  if (deleteError || (deleted ?? []).length !== ids.length) throw new Error('מחיקת המסמכים נכשלה. ייתכן שרק יוצר המסמך יכול למחוק אותו.');
  // Stored paths are editable by the document's creator, so only the files this exact document owns are removed.
  const paths = [...new Set((deleted ?? []).flatMap(ownedClosingDocPaths))] as string[];
  let filesRemoved = 0;
  if (paths.length) {
    const { supabaseAdmin } = await import('@/integrations/supabase/client.server');
    const { error: storageError } = await supabaseAdmin.storage.from('closing-docs').remove(paths);
    if (storageError) {
      console.error('[sent-documents] storage cleanup failed', storageError.message);
      return { deleted: ids.length, filesRemoved, filesWarning: true };
    }
    filesRemoved = paths.length;
  }
  return { deleted: ids.length, filesRemoved, filesWarning: false };
});
