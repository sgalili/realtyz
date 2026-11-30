import type { RitaPlatformMode } from './ritaBrokerMessaging.ts';

/** Immutable, already-framed share assets: never regenerate or alter the logo. */
export function ritaShareImage(mode: RitaPlatformMode): string {
  return `https://toraff.co.il/${mode === 'full_marketplace' ? 'og-market.png' : 'og-brokers.png'}?v=20261130`;
}

export function ritaImagePayload(phone: string, url: string) {
  return { messaging_product: 'whatsapp', to: phone, type: 'image', image: { link: url } };
}

type Send = (payload: Record<string, unknown>) => Promise<string>;

/** Service-only caller, after inbound/signature/consent verification. Never replay unknown outcomes. */
export async function orderedRitaSend(admin: any, input: {
  flow: string; step: 'image' | 'text' | 'dialing' | 'thanks' | 'menu'; phone: string;
  owner: string | null; payload: Record<string, unknown>;
}, send: Send): Promise<string> {
  const { data, error } = await admin.rpc('claim_rita_ordered_send', {
    _flow: input.flow, _step: input.step, _phone: input.phone, _owner: input.owner,
  });
  if (error) throw error;
  if (!data?.claimed) {
    if (data?.status === 'accepted' && data.provider_message_id) return data.provider_message_id;
    throw new Error('outreach_send_uncertain: previous send requires review');
  }
  try {
    const id = await send(input.payload);
    if (!id) throw new Error('outreach_send_uncertain: missing provider message id');
    const { error: saveError } = await admin.from('rita_ordered_whatsapp_sends')
      .update({ status: 'accepted', provider_message_id: id, updated_at: new Date().toISOString() })
      .eq('flow_key', input.flow).eq('step', input.step).eq('phone', input.phone);
    if (saveError) throw saveError;
    return id;
  } catch (error) {
    const { error: stateError } = await admin.from('rita_ordered_whatsapp_sends')
      .update({ status: 'needs_review', error: String(error).slice(0, 1000), updated_at: new Date().toISOString() })
      .eq('flow_key', input.flow).eq('step', input.step).eq('phone', input.phone);
    if (stateError) console.error('[rita-ordered-send] state_save_failed');
    throw error;
  }
}

/** Await provider acceptance of the caption-free image before sending separate full text. */
export async function sendRitaOpening(admin: any, input: {
  flow: string; phone: string; owner: string | null; mode: RitaPlatformMode; text: string;
  routing?: Record<string, unknown>;
}, send: Send) {
  const base = { flow: input.flow, phone: input.phone, owner: input.owner };
  const imageId = await orderedRitaSend(admin, { ...base, step: 'image',
    payload: { ...input.routing, phone_number: input.phone, image_url: ritaShareImage(input.mode) },
  }, send);
  const textId = await orderedRitaSend(admin, { ...base, step: 'text',
    payload: { ...input.routing, phone_number: input.phone, message: input.text },
  }, send);
  return { imageId, textId };
}