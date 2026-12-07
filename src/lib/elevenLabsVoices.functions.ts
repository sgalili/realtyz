import { createServerFn } from '@tanstack/react-start';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';
import { z } from 'zod';

const responseSchema = z.object({
  voices: z.array(z.object({
    voice_id: z.string().min(1).max(100),
    name: z.string().min(1).max(120),
    preview_url: z.string().nullable().optional(),
    category: z.string().nullable().optional(),
    labels: z.record(z.string(), z.string().nullable()).nullable().optional(),
  })),
});

/** Read the account's current library; no voice IDs are embedded in the app. */
export const listElevenLabsAccountVoices = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ workspace: z.string().uuid() }).strict().parse(input))
  .handler(async ({ data, context }) => {
    const { data: owner, error: ownerError } = await context.supabase.rpc('current_workspace_owner');
    const { data: allowed, error: accessError } = await context.supabase.rpc('ws_current_access', { _ws: data.workspace });
    if (ownerError || accessError || !allowed || owner !== data.workspace) throw new Error('ספריית הקול אינה זמינה במרחב העבודה');
    const key = process.env['ELEVENLABS_API_KEY'];
    if (!key) throw new Error('ElevenLabs אינו מחובר');
    const response = await fetch('https://api.elevenlabs.io/v1/voices', { headers: { 'xi-api-key': key }, signal: AbortSignal.timeout(12000) });
    if (!response.ok) throw new Error('טעינת ספריית הקול נכשלה');
    const parsed = responseSchema.parse(await response.json());
    return parsed.voices.map(row => ({ id: row.voice_id, name: row.name.trim(), previewUrl: row.preview_url ?? null, gender: row.labels?.['gender'] === 'female' ? 'female' as const : row.labels?.['gender'] === 'male' ? 'male' as const : null, premade: row.category === 'premade' }));
  });

/** Delete only the caller's own recording clone, then allow its single replacement. */
export const deleteOwnVoiceClone = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ id: z.string().uuid() }).strict().parse(input))
  .handler(async ({ data, context }) => {
    const { data: clone, error: readError } = await context.supabase.from('cloned_voices').select('id,voice_id').eq('id', data.id).eq('user_id', context.userId).eq('source', 'upload').maybeSingle();
    if (readError) throw new Error('בדיקת שיבוט הקול נכשלה');
    if (!clone) throw new Error('שיבוט הקול לא נמצא');
    const key = process.env['ELEVENLABS_API_KEY'];
    if (key) {
      const response = await fetch(`https://api.elevenlabs.io/v1/voices/${encodeURIComponent(clone.voice_id)}`, { method: 'DELETE', headers: { 'xi-api-key': key }, signal: AbortSignal.timeout(12000) });
      if (!response.ok && response.status !== 404) throw new Error('מחיקת הקול מ-ElevenLabs נכשלה');
    }
    const { error: deleteError } = await context.supabase.from('cloned_voices').delete().eq('id', clone.id).eq('user_id', context.userId).eq('source', 'upload');
    if (deleteError) throw new Error('מחיקת שיבוט הקול נכשלה');
    return { ok: true as const };
  });
