import { createServerFn } from '@tanstack/react-start';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';
import { z } from 'zod';

/** A short signed link to a chat file kept in private storage. The caller must be able to read the message itself. */
export const signChatMedia = createServerFn({ method: 'POST' })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ messageId: z.string().min(1).max(64) }).strict().parse(input))
  .handler(async ({ data, context }) => {
    const { data: row } = await context.supabase.from('messages').select('metadata').eq('id', data.messageId).maybeSingle();
    const meta = (row?.metadata ?? {}) as Record<string, unknown>;
    const path = typeof meta['media_path'] === 'string' ? meta['media_path'] : '';
    if (!/^[0-9a-f-]{36}\/incoming\/[A-Za-z0-9_-]+\.[a-z0-9]{1,5}$/.test(path)) return { url: null as string | null };
    const { supabaseAdmin } = await import('@/integrations/supabase/client.server');
    const { data: signed } = await supabaseAdmin.storage.from('personal-wa-media').createSignedUrl(path, 3600);
    return { url: signed?.signedUrl ?? null };
  });
