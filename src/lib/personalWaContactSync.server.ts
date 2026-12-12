import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database, Json } from '@/integrations/supabase/types';
import { personalGreenContacts, personalGreenRequest } from './personalWhatsAppProvider.server';
import { personalWaRecipientName, personalWaRecipientPhoto, type PersonalWaRecipient } from './personalWaRecipients';
import { applyContactSyncDetails, contactAvatarResult, CONTACT_SYNC_BATCH, prepareContactSync } from './personalWaContactSync';
import { loadPersonalConnectionByInstance } from './personalWhatsAppCampaign.server';

type Client = SupabaseClient<Database>;
function recipients(value: unknown): PersonalWaRecipient[] {
  return Array.isArray(value) ? value.filter((row): row is PersonalWaRecipient => !!row && typeof row.id === 'string' && typeof row.name === 'string') : [];
}
export async function savedPersonalContacts(admin: Client, owner: string, instance: string) {
  const saved = await admin.from('personal_wa_recipient_snapshots').select('rows').eq('user_id', owner).eq('workspace_owner_id', owner).eq('instance_id', instance).eq('kind', 'contacts').maybeSingle();
  if (saved.error) throw new Error('קריאת אנשי הקשר השמורים לא הושלמה');
  return recipients(saved.data?.rows);
}
export async function queueContactSync(admin: Client, owner: string, instance: string) {
  const result = await admin.rpc('queue_personal_wa_contact_sync', { _owner: owner, _instance: instance });
  if (result.error) throw new Error('הסנכרון ברקע לא התחיל');
}
export async function runContactSync(admin: Client, owner: string, instance: string) {
  const token = crypto.randomUUID();
  const claim = await admin.rpc('claim_personal_wa_contact_sync', { _owner: owner, _instance: instance, _token: token });
  if (claim.error) throw new Error('לא ניתן להתחיל את מנת הסנכרון');
  const job = claim.data?.[0];
  if (!job) return { processed: false };
  let rows = recipients(job.rows), cursor = job.cursor, phase = job.phase;
  let failure: string | null = null;
  try {
    // Revalidate entitlement, account ownership and exact instance before every batch.
    const connection = await loadPersonalConnectionByInstance(admin, owner, instance);
    if (phase === 'list') {
      const live = await personalGreenContacts(connection, fetch, true);
      rows = prepareContactSync(live, await savedPersonalContacts(admin, owner, instance));
      cursor = 0; phase = rows.length ? 'photos' : 'done';
    } else {
      const deadline = Date.now() + 30000;
      // Strict reads distinguish an absent/private photo from a failed request.
      for (const row of rows.slice(cursor, cursor + CONTACT_SYNC_BATCH)) {
        if (Date.now() >= deadline) break;
        const avatar = await personalGreenRequest(connection, 'getAvatar', { chatId: row.id }, fetch, 4000);
        const avatarResult = contactAvatarResult(avatar);
        if (!avatarResult.valid) throw new Error('תשובת תמונת הפרופיל אינה זמינה');
        let name: string | null = null;
        if (row.name === row.id) {
          const info = await personalGreenRequest(connection, 'getContactInfo', { chatId: row.id }, fetch, 4000);
          name = personalWaRecipientName(info && typeof info === 'object' ? info as Record<string, unknown> : {}) || null;
        }
        const detail = { id: row.id, name, photo: personalWaRecipientPhoto(avatarResult.value) };
        cursor += 1;
        rows = applyContactSyncDetails(rows, [detail]);
        await new Promise(resolve => setTimeout(resolve, 400));
      }
      if (cursor >= rows.length) phase = 'done';
    }
  } catch (error) {
    failure = error instanceof Error ? error.message.slice(0, 250) : 'סנכרון אנשי הקשר לא הושלם';
    // Slow retries do not block the browser and keep the last confirmed cursor.
    await new Promise(resolve => setTimeout(resolve, 3000));
  }
  const saved = await admin.rpc('save_personal_wa_contact_sync', { _owner: owner, _instance: instance, _token: token, _rows: rows as unknown as Json, _cursor: cursor, _phase: phase, ...(failure ? { _error: failure } : {}) });
  if (saved.error || !saved.data) throw new Error('שמירת הסנכרון לא הושלמה');
  return { processed: true, complete: phase === 'done', pendingReview: !!failure };
}