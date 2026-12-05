import { safeFetch, readCapped } from './safeFetch.ts';

type AvatarProvider = (method: string, body?: Record<string, unknown>, timeoutMs?: number) => Promise<Record<string, any>>;
type AvatarJob = { broker_id: string; whatsapp_phone: string; lease_token: string };
export type AvatarOutcome = 'saved' | 'none' | 'failed' | 'skipped';

/** Only absence is terminal; transport failures remain retryable in the durable queue. */
export function avatarResponseUrl(response: Record<string, unknown>): string | null {
  if (response['urlAvatar'] === '' || response['urlAvatar'] === null) return null;
  const value = response['urlAvatar'];
  if (typeof value !== 'string' || !value.startsWith('https://')) throw new Error('avatar_provider_unavailable');
  return value;
}

export async function importBrokerAvatar(admin: any, job: AvatarJob, provider: AvatarProvider): Promise<AvatarOutcome> {
  let outcome: AvatarOutcome = 'failed';
  let photoUrl: string | null = null;
  let uploadedPath: string | null = null;
  try {
    const [{ data: contact, error: contactError }, { data: profile, error: profileError }] = await Promise.all([
      admin.from('broker_whatsapp_contacts').select('whatsapp_phone').eq('broker_id', job.broker_id).maybeSingle(),
      admin.from('profiles').select('avatar_url').eq('id', job.broker_id).maybeSingle(),
    ]);
    if (contactError || profileError) throw new Error('avatar_identity_unavailable');
    if (!profile || contact?.whatsapp_phone !== job.whatsapp_phone || profile.avatar_url?.trim()) outcome = 'skipped';
    else {
      const url = avatarResponseUrl(await provider('getAvatar', { chatId: `${job.whatsapp_phone}@c.us` }, 3000));
      if (!url) outcome = 'none';
      else {
        const image = await safeFetch(url, { httpsOnly: true, timeoutMs: 5000, signal: AbortSignal.timeout(5000) });
        const contentType = image.headers.get('content-type')?.split(';')[0]?.trim() ?? '';
        const extension = ({ 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' } as Record<string, string>)[contentType];
        if (!image.ok || !extension) { await image.body?.cancel(); throw new Error('avatar_invalid_image'); }
        const bytes = await readCapped(image, 3_000_000);
        if (!bytes.length) throw new Error('avatar_empty_image');
        const path = `wa-avatars/${job.broker_id}-${job.lease_token}.${extension}`;
        const { error } = await admin.storage.from('media-library').upload(path, bytes, { contentType, upsert: false });
        if (error) throw new Error('avatar_storage_unavailable');
        uploadedPath = path;
        photoUrl = admin.storage.from('media-library').getPublicUrl(path).data.publicUrl;
        outcome = 'saved';
      }
    }
  } catch {
    // Never expose the provider's credential-bearing URL or crash discovery for a photo failure.
    outcome = 'failed';
  }
  const { data: finished, error } = await admin.rpc('finish_broker_whatsapp_avatar', {
    _broker: job.broker_id, _token: job.lease_token, _phone: job.whatsapp_phone, _outcome: outcome, _url: photoUrl,
  });
  if (error) return 'failed'; // The fenced lease permits recovery after an interrupted database write.
  if (uploadedPath && !finished) await admin.storage.from('media-library').remove([uploadedPath]);
  return finished ? outcome : 'skipped';
}

export async function drainBrokerAvatars(admin: any, provider: AvatarProvider, limit = 4, brokerId: string | null = null) {
  const counts = { updated: 0, none: 0, failed: 0, skipped: 0, processed: 0 };
  const started = Date.now();
  let reserved = 0;
  await Promise.all([0, 1].map(async () => {
    while (reserved < limit && Date.now() - started < 10000) {
      reserved++;
      const { data, error } = await admin.rpc('claim_broker_whatsapp_avatar', { _broker: brokerId });
      const job = data?.[0] as AvatarJob | undefined;
      if (error || !job) return;
      const outcome = await importBrokerAvatar(admin, job, provider);
      counts.processed++;
      if (outcome === 'saved') counts.updated++;
      else counts[outcome]++;
      if (brokerId) return;
    }
  }));
  return counts;
}

/** Durable trigger queue plus immediate best-effort work; the existing minute tick recovers outages. */
export function scheduleBrokerAvatars(admin: any, provider: AvatarProvider, brokerId: string | null = null) {
  const work = drainBrokerAvatars(admin, provider, brokerId ? 1 : 4, brokerId).catch(() => undefined);
  const runtime = (globalThis as unknown as { EdgeRuntime?: { waitUntil: (work: Promise<unknown>) => void } }).EdgeRuntime;
  runtime?.waitUntil(work);
  return work;
}