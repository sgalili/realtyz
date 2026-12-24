// Rita comes back at the time the person agreed on and continues from where the conversation stopped.
// Inside the 24 hour window the prepared continuation goes out as is; after it, the approved follow-up template.
import { sendWhatsApp } from './engagementJobs.ts';
import { STALL_TEMPLATE, stallTemplateStatus } from './ritaStallFollowup.ts';

const RITA = 'dc819834-1aa9-4aca-bb27-ec2c8cebde69';

type CallbackClaim = { callback_id: string; user_id: string; phone: string; message: string; window_open: boolean; first_name: string | null };

function sentId(res: { ok: boolean; body: string }): string | null {
  try { const b = JSON.parse(res.body); return res.ok && b.success === true ? String(b.message_id ?? '') || null : null; } catch { return null; }
}

async function sendCallback(admin: any, c: CallbackClaim) {
  let text = c.message; let via = 'text'; let res: { ok: boolean; status: number; body: string };
  if (c.window_open) {
    res = await sendWhatsApp({ phone_number: c.phone, tenant_id: RITA, force_official: true, message: text });
  } else {
    // Outside the window only a template may open the conversation; wait (back to pending) until it is approved.
    if ((await stallTemplateStatus(admin)) !== 'APPROVED') { await admin.from('rita_callbacks').update({ status: 'pending' }).eq('id', c.callback_id); return; }
    const name = (c.first_name ?? '').trim() || 'שוב';
    text = STALL_TEMPLATE.text.replace('{{1}}', name); via = 'template';
    res = await sendWhatsApp({ phone_number: c.phone, tenant_id: RITA, force_official: true, template_id: STALL_TEMPLATE.name, template_language: 'he', message: text,
      template_components: [{ type: 'body', parameters: [{ type: 'text', text: name }] }] });
  }
  const id = sentId(res);
  if (!id) { await admin.from('rita_callbacks').update({ status: 'failed', via, error: res.body.slice(0, 500) }).eq('id', c.callback_id); return; }
  await admin.from('rita_callbacks').update({ status: 'sent', via, message_id: id, sent_at: new Date().toISOString() }).eq('id', c.callback_id);
  const { error } = await admin.rpc('record_rita_outreach_message', { _user: c.user_id, _channel: 'whatsapp', _role: 'assistant', _content: text, _external_id: id, _kind: 'followup', _phone: c.phone });
  if (error) console.error('[rita-callback-transcript]', error.message);
}

export async function runRitaCallbacks(admin: any, limit = 10) {
  const { data, error } = await admin.rpc('claim_rita_callbacks', { _limit: limit });
  if (error) { console.error('[rita-callback-claim]', error.message); return; }
  for (const c of (data ?? []) as CallbackClaim[]) {
    try { await sendCallback(admin, c); } catch (e) {
      console.error('[rita-callback-send]', e instanceof Error ? e.message : 'failed');
      await admin.from('rita_callbacks').update({ status: 'failed', error: e instanceof Error ? e.message.slice(0, 300) : 'failed' }).eq('id', c.callback_id);
    }
  }
}
