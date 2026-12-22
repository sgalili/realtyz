// After a visitor leaves details on a listing, Rita writes first from the official WhatsApp, in her own name.
// A first business message needs a template that Meta approved; it is submitted once and sent once approved.
import { sendWhatsApp } from './engagementJobs.ts';

const RITA = 'dc819834-1aa9-4aca-bb27-ec2c8cebde69';
export const INQUIRY_TEMPLATE = {
  name: 'rita_listing_inquiry_followup',
  text: 'שלום {{1}}, כאן ריטה מTORAFF. קיבלתי את הפנייה שלך על הנכס ב{{2}}. כדי שאשלח לך את כל הפרטים ואתאם צפייה, אפשר לשאול אותך כמה שאלות קצרות כאן בוואטסאפ?',
};

async function metaCreds(admin: any) {
  const { data } = await admin.from('wa_providers').select('config').eq('provider_name', 'WBA').eq('is_active', true).eq('is_official', true).order('updated_at', { ascending: false }).limit(10);
  const cfg = (data ?? []).map((r: any) => r.config ?? {}).find((c: any) => c.waba_id && c.access_token) ?? {};
  return { waba: String(cfg.waba_id ?? Deno.env.get('META_WABA_ID') ?? '').trim(), token: String(cfg.access_token ?? Deno.env.get('META_WA_ACCESS_TOKEN') ?? '').trim(), v: String(cfg.api_version ?? 'v21.0') };
}

/** APPROVED, PENDING, REJECTED or null. Submits the template to Meta the first time it is missing. */
export async function inquiryTemplateStatus(admin: any): Promise<string | null> {
  const t = INQUIRY_TEMPLATE;
  const { data: cached } = await admin.from('wa_message_templates').select('status').eq('owner_user_id', RITA).eq('name', t.name).eq('language', 'he').maybeSingle();
  if (cached?.status === 'APPROVED') return 'APPROVED';
  const { waba, token, v } = await metaCreds(admin);
  if (!waba || !token) return null;
  const read = await fetch(`https://graph.facebook.com/${v}/${waba}/message_templates?name=${t.name}&fields=name,language,status`, { headers: { Authorization: `Bearer ${token}` } }).then(r => r.json()).catch(() => ({}));
  let found = (read?.data ?? []).find((x: any) => x.name === t.name && x.language === 'he');
  if (!found) {
    await fetch(`https://graph.facebook.com/${v}/${waba}/message_templates`, {
      method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: t.name, language: 'he', category: 'UTILITY', components: [{ type: 'BODY', text: t.text, example: { body_text: [['דנה', 'רחוב הרצל בחיפה']] } }] }),
    }).catch(() => null);
    found = { status: 'PENDING' };
  }
  const status = String(found.status).toUpperCase();
  await admin.from('wa_message_templates').upsert({ owner_user_id: RITA, name: t.name, language: 'he', category: 'UTILITY', status, body_text: t.text, variable_count: 2, has_header_variable: false, synced_at: new Date().toISOString() }, { onConflict: 'owner_user_id,name,language' });
  return status;
}

const clean = (s: string) => s.replace(/[\n\t]+/g, ' ').replace(/ {4,}/g, ' ').trim().slice(0, 120);

/** Sends Rita's first message to the visitor; returns why it did not, if it did not. */
export async function sendInquiryFollowup(admin: any, input: { phone: string; name: string; place: string }): Promise<{ sent: boolean; reason?: string }> {
  const phone = input.phone.replace(/\D/g, '').replace(/^0/, '972');
  if (!/^9725\d{8}$/.test(phone)) return { sent: false, reason: 'no_phone' };
  if ((await inquiryTemplateStatus(admin)) !== 'APPROVED') return { sent: false, reason: 'template_not_approved' };
  const first = clean(input.name).split(/\s+/)[0] || 'שלום';
  const place = clean(input.place) || 'הנכס';
  const body = INQUIRY_TEMPLATE.text.replace('{{1}}', first).replace('{{2}}', place);
  const res = await sendWhatsApp({ phone_number: phone, tenant_id: RITA, force_official: true, template_id: INQUIRY_TEMPLATE.name, template_language: 'he', message: body, template_components: [{ type: 'body', parameters: [{ type: 'text', text: first }, { type: 'text', text: place }] }] } as any);
  let ok = false; try { ok = res.ok && JSON.parse(res.body).success === true; } catch { ok = false; }
  return ok ? { sent: true } : { sent: false, reason: 'send_failed' };
}
