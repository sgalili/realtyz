import { corsHeaders } from 'npm:@supabase/supabase-js@2/cors';
import { z } from 'https://esm.sh/zod@3.25.76';
import { adminClient, requireCaller, isSuperAdmin } from '../_shared/authz.ts';
import { coldInvitationBody, firstContactBody, FIRST_CONTACT_WHATSAPP, FIRST_CONTACT_WHATSAPP_V2, FIRST_CONTACT_WHATSAPP_V4, listingsPhrase, FIRST_CONTACT_V2_BUTTONS, firstContactWhatsApp, invitationTextFor, invitationTargetPhone, BROKER_TEMPLATE_LANGUAGE, templateBody, templateHasLink, invitationTemplateName } from '../_shared/brokerInvitationTemplate.ts';
import { loadAttachment, attachmentSignedUrl, recipientFileName, markAttachmentSent } from '../_shared/invitationAttachment.ts';
import { publicSiteOrigin, shortInvitationLink, demoInvitationLink } from '../_shared/importInvitationPolicy.ts';
import { firstInvitationBlock } from '../_shared/firstInvitationEligibility.ts';
import { readBrokerInvitationRecipient, bindBrokerInvitationProfilePhone } from '../_shared/brokerInvitationRecipient.ts';
import { canAttachAcceptedInvitationToJourney } from '../_shared/brokerInvitationJourney.ts';
import { resolveBrokerTemplateApproval, type BrokerTemplateState } from '../_shared/brokerTemplateApproval.ts';
import { existingInvitationSend } from '../_shared/brokerInvitationSendState.ts';
import { reportDeployed } from '../_shared/deployMark.ts';
import { contactBlocked, SUPPRESSED_ERROR } from '../_shared/contactSuppression.ts';

reportDeployed('admin-broker-invitation', '2026-12-25a');

const schema = z.object({
  action: z.enum(['status', 'send_status', 'register', 'send', 'texts', 'save_text', 'save_email_text', 'whatsapp_eligibility']),
  text: z.string().max(4000).optional(),
  broker_id: z.string().uuid().optional(),
  gender: z.enum(['male', 'female']).nullable().optional(),
  request_id: z.string().uuid().optional(),
  consent: z.literal(true).optional(),
  demo: z.boolean().optional(),
  attachment_id: z.string().uuid().nullable().optional(),
  use_discovered_whatsapp: z.boolean().default(false),
  refresh: z.boolean().optional(),
  outreach: z.boolean().default(false),
  // Server only: the automatic resend after a Yad2 re-check replaced an undelivered number.
  as_user: z.string().uuid().optional(),
  auto_sample: z.string().uuid().optional(),
  queue_item: z.string().uuid().optional(),
}).strict();
const KNOWN_APPROVED_TEMPLATES = new Set(['toraff_broker_onboarding_b3132c8cf46f386d']);
const json = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
// The invitation banner is served by the public site; Meta receives a copy once, when the template is submitted.
const INVITE_HEADER_IMAGE = '/wa/invite-a.jpg';
const META_APP_ID = Deno.env.get('META_APP_ID') || '2885631568443536';
// Two banners rotate at send time (A/B test); the template itself is approved with banner A.
const INVITE_HEADER_VARIANTS = ['/wa/invite-a.jpg', '/wa/invite-b.jpg']; // banner C (invite-c.jpg) is for group posts only
const inviteHeaderImageUrl = (brokerId?: string) => {
  const path = brokerId ? INVITE_HEADER_VARIANTS[[...brokerId].reduce((n, c) => n + c.charCodeAt(0), 0) % INVITE_HEADER_VARIANTS.length] : INVITE_HEADER_IMAGE;
  return `${new URL(publicSiteOrigin()).origin}${path}`;
};
async function uploadHeaderImage(version: string, token: string): Promise<string> {
  const img = await fetch(inviteHeaderImageUrl(), { signal: AbortSignal.timeout(10000) });
  if (!img.ok) throw new Error(`header image fetch [${img.status}]`);
  const bytes = new Uint8Array(await img.arrayBuffer());
  const start = await fetch(`https://graph.facebook.com/${version}/${META_APP_ID}/uploads?file_name=invite.jpg&file_length=${bytes.byteLength}&file_type=image/jpeg`, { method: 'POST', headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(10000) });
  const session = await start.json() as { id?: string };
  if (!start.ok || !session.id) throw new Error(`header upload start [${start.status}]`);
  const put = await fetch(`https://graph.facebook.com/${version}/${session.id}`, { method: 'POST', headers: { Authorization: `OAuth ${token}`, file_offset: '0' }, body: bytes, signal: AbortSignal.timeout(20000) });
  const done = await put.json() as { h?: string };
  if (!put.ok || !done.h) throw new Error(`header upload [${put.status}]`);
  return done.h;
}

Deno.serve(async req => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405);
  const who = await requireCaller(req, ['user', 'service']);
  if (who instanceof Response) return who;
  let parsed;
  try { parsed = schema.safeParse(await req.json()); } catch { return json({ error: 'Invalid JSON' }, 400); }
  if (!parsed.success) return json({ error: parsed.error.flatten() }, 400);
  const input = parsed.data;
  const admin = adminClient();
  // A browser call acts as the signed-in Super Admin. The server may only resend one invitation, in the name of the
  // Super Admin who sent the first one, for an automatic Yad2 re-check that replaced the number and is claimed for sending.
  let actorId: string;
  if (who.kind === 'user') {
    if (input.as_user || input.auto_sample || input.queue_item || !await isSuperAdmin(who.userId)) return json({ error: 'Super Admin required' }, 403);
    actorId = who.userId;
  } else {
    if (input.action !== 'send' || !input.as_user || (!input.auto_sample === !input.queue_item) || !input.broker_id || !await isSuperAdmin(input.as_user)) return json({ error: 'Super Admin required' }, 403);
    if (input.auto_sample) {
      const { data: sample } = await admin.from('broker_wa_audit_samples').select('broker_id,auto,auto_resend_status,fixed_at').eq('id', input.auto_sample).maybeSingle();
      if (!sample || !sample.auto || sample.auto_resend_status !== 'sending' || !sample.fixed_at || sample.broker_id !== input.broker_id) return json({ error: 'Automatic resend not claimed' }, 409);
    } else {
      // The cloud queue runner: one claimed stack item, sent in the name of the Super Admin who queued it.
      const { data: item } = await admin.from('broker_invite_queue').select('broker_id,channel,status,created_by').eq('id', input.queue_item!).maybeSingle();
      if (!item || item.status !== 'sending' || item.channel !== 'whatsapp' || item.broker_id !== input.broker_id || item.created_by !== input.as_user || input.request_id !== input.queue_item) return json({ error: 'Queue item not claimed' }, 409);
    }
    actorId = input.as_user;
  }
  const caller = { userId: actorId };
  if (input.action === 'send_status') {
    if (!input.broker_id || !input.request_id) return json({ error: 'נדרשים מתווך ומזהה שליחה' }, 400);
    const { data: prior, error } = await admin.from('broker_invitation_sends').select('status,message_id,broker_id,template_name,created_by').eq('request_id', input.request_id).maybeSingle();
    if (error) return json({ error: 'בדיקת היסטוריית השליחה נכשלה' }, 503);
    const result = prior && existingInvitationSend(prior, caller.userId, input.broker_id);
    return result ? json(result) : json({ error: 'לא נמצאה שליחה נגישה לבדיקה' }, 404);
  }
  const demo = input.demo ?? true;
  // Wording is fixed server-side; on send the recipient's saved gender decides the variant.
  let gender: unknown = input.gender;
  // A developer's marketing-company contact, when saved, receives the invitation and sign-in code.
  let contact: { name: string | null; phone: string | null; gender: string | null } | null = null;
  if (input.broker_id) {
    const { data: g } = await admin.from('profiles').select('gender').eq('id', input.broker_id).maybeSingle();
    gender = g?.gender;
    const { data: dev } = await admin.from('developers').select('marketing_company_id').eq('workspace_owner_id', input.broker_id).not('marketing_company_id', 'is', null).order('created_at').limit(1).maybeSingle();
    const { data: proj } = dev ? { data: null } : await admin.from('developer_projects').select('marketing_company_id').eq('workspace_owner_id', input.broker_id).not('marketing_company_id', 'is', null).order('created_at').limit(1).maybeSingle();
    const companyId = dev?.marketing_company_id ?? proj?.marketing_company_id;
    if (companyId) {
      const { data: mc } = await admin.from('marketing_companies').select('contact_name,contact_phone,contact_gender').eq('id', companyId).maybeSingle();
      if (mc?.contact_phone) { contact = { name: mc.contact_name, phone: mc.contact_phone, gender: mc.contact_gender }; if (mc.contact_gender) gender = mc.contact_gender; }
    }
    if (!contact) {
      // Contact saved directly on the developer (no marketing company).
      const { data: dc } = await admin.from('developers').select('contact_name,contact_phone,contact_gender').eq('workspace_owner_id', input.broker_id).not('contact_phone', 'is', null).order('created_at').limit(1).maybeSingle();
      if (dc?.contact_phone) { contact = { name: dc.contact_name, phone: dc.contact_phone, gender: dc.contact_gender }; if (dc.contact_gender) gender = dc.contact_gender; }
    }
  }
  let roles: string[] = [];
  let demoLink: string | null = null;
  if (input.broker_id) {
    const { data: roleRows, error: roleError } = await admin.from('user_roles').select('role').eq('user_id', input.broker_id);
    if (roleError) return json({ error: 'קריאת סוג המשתמש נכשלה' }, 500);
    roles = (roleRows ?? []).map(role => String(role.role));
    demoLink = demoInvitationLink(publicSiteOrigin(), roles);
  }
  const readInvitationState = async (brokerId: string) => {
    const [{ data: onboarding, error: onboardingError }, { data: account, error: accountError }] = await Promise.all([
      admin.from('admin_broker_onboarding').select('user_id,invitation_link_token,first_invitation_at,first_login_at,invitation_message_id,invitation_restart_at').eq('user_id', brokerId).maybeSingle(),
      admin.auth.admin.getUserById(brokerId),
    ]);
    if (onboardingError || accountError || !account.user || account.user.id !== brokerId) throw new Error('לא ניתן לבדוק את מצב ההצטרפות כרגע. יש לרענן לפני שליחה.');
    return { onboarding, account: account.user, blocked: firstInvitationBlock(onboarding, account.user.last_sign_in_at) };
  };
  let invitationState: Awaited<ReturnType<typeof readInvitationState>> | undefined;
  // Read-only preflight exposes the same lifecycle rule enforced again on send.
  if (input.broker_id && ['status', 'whatsapp_eligibility'].includes(input.action)) {
    try { invitationState = await readInvitationState(input.broker_id); }
    catch (e) { return json({ error: e instanceof Error ? e.message : 'בדיקת ההצטרפות נכשלה' }, 503); }
  }
  const eligibility = () => ({ can_send: !!invitationState && !invitationState.blocked, ...invitationState?.blocked });
  if (input.action === 'whatsapp_eligibility') {
    if (!input.broker_id) return json({ error: 'נדרש מתווך לבדיקת מספר WhatsApp' }, 400);
    const { data: importedBroker, error: importedError } = await admin.from('admin_broker_onboarding').select('imported_license_number').eq('user_id', input.broker_id).not('import_source', 'is', null).maybeSingle();
    if (importedError) return json({ error: 'בדיקת המתווך נכשלה' }, 500);
    const isBroker = roles.some(role => ['agent', 'lead_agent', 'managing_broker', 'junior_agent'].includes(role)) || !!importedBroker || !!invitationState?.onboarding?.invitation_restart_at;
    if (!isBroker) return json({ eligible: false });
    const { data: profile, error: profileError } = await admin.from('profiles').select('phone').eq('id', input.broker_id).single();
    if (profileError || !profile) return json({ error: 'בדיקת מספר הפרופיל נכשלה' }, 500);
    try {
      const recipient = await readBrokerInvitationRecipient(admin, input.broker_id, profile.phone, invitationState?.account);
      return json({ eligible: recipient.phone !== null, recipient_phone: recipient.phone, ...eligibility() });
    } catch (e) { return json({ eligible: false, can_send: false, reason: e instanceof Error ? e.message : 'בדיקת מספר WhatsApp נכשלה' }); }
  }
  const { data: saved } = await admin.from('broker_invitation_template_texts').select('gender,body');
  const savedFor = (g: unknown) => invitationTextFor(saved?.find(r => r.gender === (g === 'female' ? 'female' : 'male'))?.body, g, roles);
  if (input.action === 'texts') return json({ male: savedFor('male'), female: savedFor('female'), ...(input.broker_id ? { recipient: savedFor(gender), email_recipient: saved?.find(r => r.gender === 'email_first_contact')?.body ?? firstContactBody('email'), recipient_gender: gender === 'female' ? 'female' : 'male', demo_link: demoLink } : {}) });
  if (input.action === 'save_email_text') {
    // Global first-outreach email default only; the WhatsApp template is fixed and never touched here.
    const t = (input.text ?? '').trim();
    if (t.length < 20 || t.length > 4000) return json({ error: 'נוסח המייל חייב להכיל 20 עד 4000 תווים' }, 400);
    const { error } = await admin.from('broker_invitation_template_texts').upsert({ gender: 'email_first_contact', body: t, updated_by: caller.userId, updated_at: new Date().toISOString() });
    if (error) return json({ error: 'שמירת הנוסח הכללי נכשלה' }, 500);
    return json({ ok: true });
  }
  if (input.action === 'save_text') {
    if (input.gender !== 'male' && input.gender !== 'female') return json({ error: 'יש לבחור נוסח לגברים או לנשים' }, 400);
    try {
      const candidate = templateBody(input.text ?? '');
      if (demo && !templateHasLink(candidate)) return json({ error: 'תבנית דמו חייבת לכלול את {authLink} כדי לשלוח קישור צפייה' }, 400);
    } catch (e) { return json({ error: e instanceof Error ? e.message : 'נוסח לא תקין' }, 400); }
    const { error } = await admin.from('broker_invitation_template_texts').upsert({ gender: input.gender, body: (input.text ?? '').trim(), updated_by: caller.userId, updated_at: new Date().toISOString() });
    if (error) return json({ error: 'שמירת הנוסח נכשלה' }, 500);
    gender = input.gender;
  }
  let text = savedFor(gender);
  let outreachAddress: string | null = null;
  let listingCount = 0;
  if(input.outreach){
    if(!input.broker_id)return json({error:'נדרש מתווך למסלול הפנייה'},400);
    const {data:j,error:je}=await admin.from('broker_outreach_journeys').select('enabled,message_consent_at,opted_out_at').eq('broker_id',input.broker_id).maybeSingle();
    const {data:listing,error:le}=await admin.from('listings').select('address,city').eq('workspace_owner_id',input.broker_id).eq('source','yad2').not('address','is',null).order('created_at',{ascending:false}).limit(1).maybeSingle();
    if(je||le)return json({error:'טעינת מסלול הפנייה נכשלה'},500);
    if(!j?.enabled||!j.message_consent_at||j.opted_out_at)return json({error:'נדרשת הסכמה מתועדת להפעלת מסלול הפנייה'},409);
    if(!listing?.address||!listing.city)return json({error:'אין כתובת ועיר מאומתות ממודעת יד2 לפנייה האישית'},409);
    outreachAddress=[listing.address,listing.city].join(', ');
    text=firstContactWhatsApp(gender);
  }
  // Every first WhatsApp invitation uses the fixed short opt-in template; saved/legacy long texts never reach the recipient.
  if(!input.outreach && input.action!=='save_text'){
    const {data:listing}=input.broker_id?await admin.from('listings').select('address,city').eq('workspace_owner_id',input.broker_id).eq('source','yad2').not('address','is',null).order('created_at',{ascending:false}).limit(1).maybeSingle():{data:null};
    outreachAddress=listing?.address?[listing.address,listing.city].filter(Boolean).join(', '):'יד2';
    // The personal first message names how many of the broker's listings are already in the account.
    if(input.broker_id){
      const {count}=await admin.from('listings').select('id',{count:'exact',head:true}).eq('workspace_owner_id',input.broker_id).eq('source','yad2');
      listingCount=count??0;
    }
    text=firstContactWhatsApp(gender);
  }
  const firstContact = text===FIRST_CONTACT_WHATSAPP || text===firstContactWhatsApp('female');
  let body: string;
  try { body = firstContact ? text : templateBody(text); } catch (e) { return json({ error: e instanceof Error ? e.message : 'Invalid template' }, 400); }
  let name = await invitationTemplateName(body);
  let headerImage = '';
  if (input.action === 'send') {
    if (!input.broker_id || !input.request_id || !input.consent) return json({ error: 'נדרשים מתווך, מזהה שליחה ואישור הסכמת הנמען' }, 400);
    // Resolve a lost accepted response before applying the now-invited lifecycle guard.
    const { data: prior, error: priorError } = await admin.from('broker_invitation_sends').select('status,message_id,broker_id,template_name,created_by').eq('request_id', input.request_id).maybeSingle();
    if (priorError) return json({ error: 'בדיקת היסטוריית השליחה נכשלה' }, 503);
    if (prior) {
      const result = existingInvitationSend(prior, caller.userId, input.broker_id, name);
      if (result) return json(result);
      return json({ error: 'שליחה זו כבר החלה. יש לבדוק את הסטטוס לפני ניסיון נוסף.' }, 409);
    }
    try { invitationState = await readInvitationState(input.broker_id); }
    catch (e) { return json({ error: e instanceof Error ? e.message : 'בדיקת ההצטרפות נכשלה' }, 503); }
    // This is an expected no-send outcome, not a runtime failure or a successful delivery.
    if (invitationState.blocked) return json({ success: false, status: 'skipped', ...invitationState.blocked });
  }
  if (input.action === 'send' && demo && !firstContact && !templateHasLink(body)) return json({ error: 'תבנית הדמו אינה כוללת קישור. יש לעדכן אותה ולהגיש ל-Meta מחדש.' }, 409);
  try {
    // Use only the platform's already configured official number, never the target broker's WABA.
    const { data: rows, error: configError } = await admin.from('wa_providers').select('config').eq('provider_name', 'WBA').eq('is_official', true).eq('is_active', true).order('updated_at', { ascending: false });
    if (configError) throw new Error('קריאת חיבור WhatsApp נכשלה');
    // Saved rows hold only display/health data; the platform's own IDs come from server secrets.
    const cfg = rows?.map(r => r.config as Record<string, unknown>).filter(c => String(c.display_phone_number ?? c.phone_number ?? '').replace(/\D/g, '') === '972537983832')
      .map(c => ({ ...c, waba_id: c.waba_id || Deno.env.get('META_WABA_ID'), phone_number_id: c.phone_number_id || Deno.env.get('META_WA_PHONE_NUMBER_ID') }))
      .find(c => c.waba_id && c.phone_number_id && (c.access_token || Deno.env.get('META_WA_ACCESS_TOKEN')));
    if (!cfg) return json({ error: 'פרטי חשבון WhatsApp הרשמי אינם זמינים' }, 503);
    const token = String(cfg.access_token || Deno.env.get('META_WA_ACCESS_TOKEN') || '');
    const version = String(cfg.api_version || 'v25.0');
    if (!/^v\d+\.0$/.test(version) || !/^\d+$/.test(String(cfg.waba_id)) || !/^\d+$/.test(String(cfg.phone_number_id))) return json({ error: 'הגדרת WhatsApp הרשמי אינה תקינה' }, 503);
    const call = async (path: string, payload?: unknown) => {
      const res = await fetch(`https://graph.facebook.com/${version}/${path}`, { method: payload ? 'POST' : 'GET', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, ...(payload ? { body: JSON.stringify(payload) } : {}), signal: AbortSignal.timeout(input.action === 'send' ? 20000 : 10000) });
      const raw = await res.text();
      if (!res.ok) { console.error(`Meta broker invitation [${res.status}]: ${raw}`); throw new Error(`[${res.status}]: ${raw}`); }
      const data = JSON.parse(raw);
      if (data.error) throw new Error(`[${res.status}]: ${raw}`);
      return data;
    };
    // The first message with buttons replaces the text one as soon as Meta approves it; the version with the banner image
    // replaces both once approved. Each is submitted on first use and checked again on every later send.
    if (firstContact && (input.action === 'send' || input.action === 'register')) {
      const v2Name = await invitationTemplateName(`${FIRST_CONTACT_WHATSAPP_V2}|${FIRST_CONTACT_V2_BUTTONS.join('|')}`);
      const v3Name = await invitationTemplateName(`${FIRST_CONTACT_WHATSAPP_V2}|${FIRST_CONTACT_V2_BUTTONS.join('|')}|img:${INVITE_HEADER_IMAGE}`);
      const v2Components = [
        { type: 'BODY', text: FIRST_CONTACT_WHATSAPP_V2, example: { body_text: [['ישראל', 'הרצל 10, תל אביב']] } },
        { type: 'BUTTONS', buttons: FIRST_CONTACT_V2_BUTTONS.map(t => ({ type: 'QUICK_REPLY', text: t })) },
      ];
      const v4Name = await invitationTemplateName(`${FIRST_CONTACT_WHATSAPP_V4}|${FIRST_CONTACT_V2_BUTTONS.join('|')}|img:${INVITE_HEADER_IMAGE}`);
      const lookup = async (n: string) => ((await call(`${cfg.waba_id}/message_templates?name=${n}&fields=name,status,language&limit=10`)).data ?? []).find((t: { name: string; language: string }) => t.name === n && t.language === BROKER_TEMPLATE_LANGUAGE) as { status?: string } | undefined;
      // The personal version (how many of the broker's listings are in the account, with the A/B banner) wins once approved, for brokers with listings.
      try {
        const v4 = await lookup(v4Name);
        if (v4?.status === 'APPROVED' && listingCount > 0) { body = FIRST_CONTACT_WHATSAPP_V4; name = v4Name; text = FIRST_CONTACT_WHATSAPP_V4; headerImage = inviteHeaderImageUrl(input.broker_id); }
        else if (!v4) {
          const handle = await uploadHeaderImage(version, token);
          await call(`${cfg.waba_id}/message_templates`, { name: v4Name, language: BROKER_TEMPLATE_LANGUAGE, category: 'MARKETING', components: [{ type: 'HEADER', format: 'IMAGE', example: { header_handle: [handle] } }, { type: 'BODY', text: FIRST_CONTACT_WHATSAPP_V4, example: { body_text: [['ישראל', 'הרצל 10, תל אביב', '12 הנכסים שלך']] } }, v2Components[1]] });
        }
      } catch (e) { console.error('[broker-invitation] personal template', e instanceof Error ? e.message : e); }
      if (!headerImage) try {
        const v3 = await lookup(v3Name);
        if (v3?.status === 'APPROVED') { body = FIRST_CONTACT_WHATSAPP_V2; name = v3Name; text = FIRST_CONTACT_WHATSAPP_V2; headerImage = inviteHeaderImageUrl(input.broker_id); }
        else if (!v3) {
          const handle = await uploadHeaderImage(version, token);
          await call(`${cfg.waba_id}/message_templates`, { name: v3Name, language: BROKER_TEMPLATE_LANGUAGE, category: 'MARKETING', components: [{ type: 'HEADER', format: 'IMAGE', example: { header_handle: [handle] } }, ...v2Components] });
        }
      } catch (e) { console.error('[broker-invitation] image template', e instanceof Error ? e.message : e); }
      if (!headerImage) try {
        const found = await lookup(v2Name);
        if (found?.status === 'APPROVED') { body = FIRST_CONTACT_WHATSAPP_V2; name = v2Name; text = FIRST_CONTACT_WHATSAPP_V2; }
        else if (!found) await call(`${cfg.waba_id}/message_templates`, { name: v2Name, language: BROKER_TEMPLATE_LANGUAGE, category: 'MARKETING', components: v2Components });
      } catch (e) { console.error('[broker-invitation] buttons template', e instanceof Error ? e.message : e); }
    }
    // Approval is scoped to the official account, exact content hash and language.
    const { data: cached, error: cacheError } = await admin.from('broker_template_approval_cache').select('status,body_text').eq('waba_id', String(cfg.waba_id)).eq('template_name', name).eq('language', BROKER_TEMPLATE_LANGUAGE).maybeSingle();
    if (cacheError) console.error('invitation approval cache read', cacheError.message);
    const saveTemplate = async (value: BrokerTemplateState | undefined) => {
      const { error } = await admin.from('broker_template_approval_cache').upsert({ waba_id: String(cfg.waba_id), template_name: name, language: BROKER_TEMPLATE_LANGUAGE, body_text: body, status: value?.status ?? 'NOT_REGISTERED', checked_at: new Date().toISOString() });
      if (error) console.error('invitation approval cache save', error.message);
    };
    let template = await resolveBrokerTemplateApproval({ name, language: BROKER_TEMPLATE_LANGUAGE, body, refresh: input.refresh === true, knownApproved: KNOWN_APPROVED_TEMPLATES.has(name), cached: cached ?? null,
      readLive: async () => {
        const live = await call(`${cfg.waba_id}/message_templates?name=${name}&fields=name,status,language,components&limit=100`);
        return live.data?.find((t: BrokerTemplateState) => t.name === name && t.language === BROKER_TEMPLATE_LANGUAGE);
      }, save: saveTemplate });
    if ((input.action === 'register' || input.action === 'save_text') && !template) {
      template = await call(`${cfg.waba_id}/message_templates`, { name, language: BROKER_TEMPLATE_LANGUAGE, category: 'MARKETING', components: [{ type: 'BODY', text: body, example: { body_text: [firstContact ? ['ישראל','הרצל 10, תל אביב'] : templateHasLink(body) ? ['ישראל ישראלי', 'https://toraff.co.il/auth'] : ['ישראל ישראלי']] } }] });
      await saveTemplate(template);
    }
    if (input.action !== 'send') return json({ name, status: template?.status ?? 'NOT_REGISTERED', text:firstContact?text.replace('{{2}}',outreachAddress??''):text, sender: '972537983832', demo_link: demoLink, ...eligibility() });
    if (!input.broker_id || !input.request_id || !input.consent) return json({ error: 'נדרשים מתווך, מזהה שליחה ואישור הסכמת הנמען' }, 400);
    if (template?.status !== 'APPROVED') return json({ error: template?.status === 'PENDING' ? 'השליחה חסומה: נוסח ההזמנה ממתין לאישור Meta. המתווך נשאר ברשימת הממתינים ואפשר לשלוח מיד לאחר האישור.' : 'התבנית טרם אושרה ב-Meta', status: template?.status ?? 'NOT_REGISTERED' }, 409);
    const { data: broker, error: brokerError } = await admin.from('profiles').select('id,full_name,phone').eq('id', input.broker_id).single();
    const invitedRoles = ['agent', 'lead_agent', 'managing_broker', 'junior_agent', 'developer', 'marketing_company', 'property_owner', 'property_seeker', 'affiliate'];
    const { data: importedBroker } = await admin.from('admin_broker_onboarding').select('imported_license_number').eq('user_id', input.broker_id).not('import_source', 'is', null).maybeSingle();
    const restartedInvitation = !!invitationState.onboarding?.invitation_restart_at;
    if (brokerError || !broker || (!roles.some(role => invitedRoles.includes(role)) && !importedBroker && !restartedInvitation)) return json({ error: 'הנמען אינו חשבון הממתין להזמנה' }, 400);
    // A managed or explicitly restarted invitation needs no license or broker role; prefer personal WhatsApp then own profile phone.
    const isBrokerRecipient = roles.some(role => ['agent','lead_agent','managing_broker','junior_agent'].includes(role)) || !!importedBroker || restartedInvitation;
    const useSavedWhatsApp = isBrokerRecipient || input.use_discovered_whatsapp;
    const recipient = useSavedWhatsApp ? await readBrokerInvitationRecipient(admin, broker.id, broker.phone, invitationState.account) : null;
    const phone = useSavedWhatsApp ? recipient?.phone : invitationTargetPhone(null, contact?.phone ?? null, broker.phone, false);
    if (isBrokerRecipient && !phone) return json({ error: 'חסר מספר נייד תקין להזמנה. יש לשמור מספר וואטסאפ אישי או מספר נייד בפרופיל המתווך.' }, 409);
    if (!phone) return json({ error: 'חסר מספר נייד תקין למתווך' }, 400);
    if (await contactBlocked(admin, phone, { userId: broker.id })) return json({ success: false, status: 'skipped', reason: 'removal_request', error: SUPPRESSED_ERROR });
    // Approval/contact lookups can take time; recheck lifecycle immediately before claiming.
    invitationState = await readInvitationState(broker.id);
    if (invitationState.blocked) return json({ success: false, status: 'skipped', ...invitationState.blocked });
    const onboarding = invitationState.onboarding;
    if (!onboarding) return json({ error: 'לא ניתן לאשר את מצב ההצטרפות' }, 503);
    // The profile phone (often a Yad2 forwarding number) is never a WhatsApp number. Only a WhatsApp number found in a
    // Yad2 chat, or one saved by hand, may receive the invitation.
    if (recipient?.usesProfilePhone) return json({ success: false, status: 'skipped', reason: 'no_verified_whatsapp', error: 'אין עדיין מספר וואטסאפ מאומת מיד2. מספר הטלפון בפרופיל לא משמש לוואטסאפ.' });
    const { error: claimError } = await admin.from('broker_invitation_sends').insert({ request_id: input.request_id, broker_id: broker.id, created_by: caller.userId, template_name: name });
    if (claimError) {
      if (claimError.code !== '23505') return json({ error: 'רישום השליחה נכשל. לא נשלחה הזמנה.' }, 503);
      const { data: prior, error: priorError } = await admin.from('broker_invitation_sends').select('status,message_id,broker_id,template_name,created_by').eq('request_id', input.request_id).maybeSingle();
      if (priorError) return json({ error: 'בדיקת היסטוריית השליחה נכשלה' }, 503);
      const result = prior && existingInvitationSend(prior, caller.userId, broker.id, name);
      if (result) return json(result);
      return json({ error: 'שליחה זו כבר החלה. יש לבדוק את הסטטוס לפני ניסיון נוסף.' }, 409);
    }
    let sent;
    try {
      const site = new URL(publicSiteOrigin());
      if (site.protocol !== 'https:' || /lovable\./.test(site.hostname)) throw new Error('Invalid public site');
      const link = demo ? demoLink : shortInvitationLink(site.origin, onboarding.invitation_link_token);
      if (!link) throw new Error('Missing invitation link');
      sent = await call(`${cfg.phone_number_id}/messages`, { messaging_product: 'whatsapp', to: phone, type: 'template', template: { name, language: { code: BROKER_TEMPLATE_LANGUAGE }, components: [...(headerImage ? [{ type: 'header', parameters: [{ type: 'image', image: { link: headerImage } }] }] : []), { type: 'body', parameters: [{ type: 'text', text: (contact?.name || broker.full_name)?.trim().split(/\s+/)[0] || 'מתווך' }, ...(firstContact ? [{type:'text',text:outreachAddress??''}, ...(body === FIRST_CONTACT_WHATSAPP_V4 ? [{ type: 'text', text: listingsPhrase(listingCount) }] : [])] : templateHasLink(body) ? [{ type: 'text', text: link }] : [])] }] } });
    } catch (e) {
      await admin.from('broker_invitation_sends').update({ status: 'unknown' }).eq('request_id', input.request_id);
      throw e;
    }
    const messageId = sent.messages?.[0]?.id;
    if (!messageId) return json({ error: 'Meta לא החזירה מזהה הודעה; יש לבדוק לפני שליחה חוזרת' }, 502);
    const { error: sendError } = await admin.from('broker_invitation_sends').update({ status: 'accepted', message_id: messageId }).eq('request_id', input.request_id);
    const { error: trackError } = await admin.from('admin_broker_onboarding').update({ invited_at: new Date().toISOString(), invitation_message_id: messageId }).eq('user_id', broker.id);
    if (sendError || trackError) return json({ error: 'Meta קיבלה את ההודעה אך עדכון שלב ההצטרפות נכשל. אין לשלוח שוב.', message_id: messageId }, 500);
    // Every accepted broker first-contact invitation needs its durable reply journey.
    // Without it the official webhook falls through to generic Rita and the post-consent sequence stalls.
    if (isBrokerRecipient && !input.outreach) {
      const { data: existingJourney, error: existingJourneyError } = await admin.from('broker_outreach_journeys').select('broker_id,enabled,opted_out_at,outreach_message_id').eq('broker_id', broker.id).maybeSingle();
      if (existingJourneyError) return json({ error: 'ההודעה התקבלה אך בדיקת מסלול ההזמנה נכשלה. אין לשלוח שוב.', message_id: messageId }, 500);
      if (!existingJourney) {
        const now = new Date().toISOString();
        const { error: journeyError } = await admin.from('broker_outreach_journeys').insert({ broker_id: broker.id, workspace_owner_id: broker.id, created_by: caller.userId, enabled: true, message_consent_at: now, consent_note: 'אישור שליחת הזמנה רשמית ב-Meta', outreach_message_id: messageId, outreach_channel: 'whatsapp', stage: 'outreach_accepted', run_started_at: now, updated_at: now });
        if (journeyError) return json({ error: 'ההודעה התקבלה אך רישום מסלול ההזמנה נכשל. אין לשלוח שוב.', message_id: messageId }, 500);
      } else if (canAttachAcceptedInvitationToJourney(existingJourney)) {
        const { error: journeyError } = await admin.from('broker_outreach_journeys').update({ outreach_message_id: messageId, outreach_channel: 'whatsapp', stage: 'outreach_accepted', updated_at: new Date().toISOString() }).eq('broker_id', broker.id).is('outreach_message_id', null);
        if (journeyError) return json({ error: 'ההודעה התקבלה אך רישום מסלול ההזמנה נכשל. אין לשלוח שוב.', message_id: messageId }, 500);
      }
    }
    { const first = (contact?.name || broker.full_name)?.trim().split(/\s+/)[0] || 'מתווך';
      const shown = String(body ?? '').replace(/\{\{1\}\}/g, first).replace(/\{\{2\}\}/g, firstContact ? (outreachAddress ?? '') : '').replace(/\{\{3\}\}/g, listingsPhrase(listingCount));
      const { error: logError } = await admin.rpc('record_rita_whatsapp_message', { _phone: phone, _role: 'assistant', _content: shown || `[תבנית ${name}]`, _external_id: messageId, _kind: 'invitation', _user: broker.id });
      if (logError) console.error('[rita-transcript] invitation', logError.message); }
    if(input.outreach){
      const {error:journeyError}=await admin.from('broker_outreach_journeys').update({outreach_message_id:messageId,outreach_channel:'whatsapp',stage:'outreach_accepted'}).eq('broker_id',broker.id);
      if(journeyError)return json({error:'ההודעה התקבלה אך רישום מסלול הפנייה נכשל. אין לשלוח שוב.',message_id:messageId},500);
    }
    // Attachment follows the approved template as a document message; Meta may reject it outside an open 24h conversation.
    let attachment_status: string | undefined;
    if (input.attachment_id) {
      try {
        const a = await loadAttachment(admin, input.attachment_id);
        if (a) { await call(`${cfg.phone_number_id}/messages`, { messaging_product: 'whatsapp', to: phone, type: 'document', document: { link: await attachmentSignedUrl(admin, a), filename: recipientFileName(a.file_name) } }); await markAttachmentSent(admin, a.id); attachment_status = 'sent'; }
      } catch (e) { console.error('invitation attachment failed', e); attachment_status = 'failed'; }
    }
    return json({ success: true, message_id: messageId, status: 'accepted', attachment_status });
  } catch (e) { return json({ error: e instanceof Error ? e.message : 'שליחת ההזמנה נכשלה' }, 502); }
});