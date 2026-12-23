import { corsHeaders } from 'npm:@supabase/supabase-js@2/cors';
import { z } from 'npm:zod@3';
import { createClient } from 'npm:@supabase/supabase-js@2';
import { adminClient, isSuperAdmin, requireCaller, safeEqual } from '../_shared/authz.ts';
import { GROW_CUSTOMER_FIELDS, GROW_PAYMENT_METHODS, GROW_SUBSCRIPTION_AMOUNT_ILS, growConfigurationReady, isMakeWebhookUrl, validGrowPaymentUrl, extractGrowPaymentUrl, describeMakeResponse, personalWaPaymentSuccessUrl } from '../_shared/growPayment.ts';
import { deliverPaymentSms } from './paymentSms.ts';
import { sendSms019 } from '../_shared/sms019.ts';
import { callGrowMake, growMakeReady, growMakeTarget } from '../_shared/growMake.ts';
import { canSaveGrowCard } from '../_shared/growLeadBilling.ts';
import { validWalletPackage, walletPackage } from '../_shared/walletPackage.ts';
import { developerPlanQuote } from '../_shared/developerSubscription.ts';
import { notifyPersonalWhatsAppRequest } from './personalWhatsApp.ts';
import { reportDeployed } from '../_shared/deployMark.ts';
reportDeployed('grow-payments', '2026-12-23e');
const PERSONAL_WA_AMOUNT_ILS = 59;

const capabilitySchema = z.object({ methods: z.array(z.object({ id: z.enum(GROW_PAYMENT_METHODS), fields: z.array(z.enum(GROW_CUSTOMER_FIELDS)).max(4) })).max(5) });
// Default offer shown when the Make scenario answers without a methods list.
// Payment still only completes through Make create + verified notify.
const DEFAULT_METHODS = [{ id: 'card' as const, fields: ['full_name', 'phone', 'email'] as (typeof GROW_CUSTOMER_FIELDS[number])[] }];
function normalizeCapabilities(raw: unknown) {
  const source = Array.isArray(raw) ? raw : (raw && typeof raw === 'object' ? (raw as Record<string, unknown>).methods ?? (raw as Record<string, unknown>).data : undefined);
  if (!Array.isArray(source)) return null;
  const methods = source.map(m => typeof m === 'string' ? { id: m, fields: DEFAULT_METHODS[0].fields } : m && typeof m === 'object' ? { id: (m as Record<string, unknown>).id, fields: Array.isArray((m as Record<string, unknown>).fields) ? ((m as Record<string, unknown>).fields as unknown[]).filter(f => (GROW_CUSTOMER_FIELDS as readonly unknown[]).includes(f)).slice(0, 4) : DEFAULT_METHODS[0].fields } : null)
    .filter(m => m && (GROW_PAYMENT_METHODS as readonly unknown[]).includes(m.id)).slice(0, 5);
  const parsed = capabilitySchema.safeParse({ methods });
  return parsed.success && parsed.data.methods.length ? parsed.data.methods : null;
}
async function capabilities(environment: string) {
  const raw = await callMake(environment, { action: 'capabilities', environment });
  const methods = normalizeCapabilities(raw);
  if (methods) return methods;
  console.warn('[grow-payments] capabilities fallback; keys:', raw && typeof raw === 'object' ? Object.keys(raw).join(',') : typeof raw);
  return DEFAULT_METHODS;
}

async function cancelCodeHash(userId: string, code: string) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`personal-wa-cancel:${userId}:${code}`));
  return Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2, '0')).join('');
}
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
const schema = z.discriminatedUnion('action', [
  z.object({ action: z.literal('status') }), z.object({ action: z.literal('test') }),
  z.object({ action: z.literal('offer') }),
  z.object({ action: z.literal('developer_offer') }),
  z.object({ action: z.literal('developer_create'), payment_method: z.enum(GROW_PAYMENT_METHODS), terms_accepted: z.literal(true), full_name: z.string().trim().max(150).default(''), phone: z.string().regex(/^05\d{8}$/), email: z.string().max(254).optional(), national_id: z.string().max(9).optional() }),
  z.object({ action: z.literal('topup_offer') }),
  z.object({ action: z.literal('topup_create'), amount_ils: z.number().refine(validWalletPackage), payment_method: z.enum(GROW_PAYMENT_METHODS), full_name: z.string().trim().max(150).default(''), phone: z.string().regex(/^05\d{8}$/), email: z.string().max(254).optional(), national_id: z.string().max(9).optional() }),
  z.object({ action: z.literal('create'), payment_method: z.enum(GROW_PAYMENT_METHODS), card_mandate: z.boolean().default(false), full_name: z.string().trim().max(150).default(''), phone: z.string().regex(/^05\d{8}$/), email: z.string().max(254).optional(), national_id: z.string().max(9).optional() }),
  z.object({ action: z.literal('personal_wa_offer') }),
  z.object({ action: z.literal('personal_wa_create'), terms_accepted: z.literal(true), connection_id: z.string().uuid().optional(), full_name: z.string().trim().max(150).default(''), phone: z.string().regex(/^05\d{8}$/), email: z.string().max(254).optional(), national_id: z.string().max(9).optional() }),
  z.object({ action: z.literal('personal_wa_cancel'), connection_id: z.string().uuid() }),
  // Cancelling the main personal WhatsApp: an SMS code to the account's phone first, then the code confirms.
  z.object({ action: z.literal('personal_wa_cancel_code') }),
  z.object({ action: z.literal('personal_wa_cancel_verify'), code: z.string().regex(/^\d{6}$/) }),
  // Super Admin one-off card charge; it was missing here, so every quick charge was rejected as invalid_request.
  z.object({ action: z.literal('quick_charge'), amount_ils: z.number(), full_name: z.string().max(150).default(''), phone: z.string(), title: z.string().max(150).default('') }),
  // Super Admin end-to-end check of one environment, step by step, without charging anyone.
  z.object({ action: z.literal('diagnose'), environment: z.enum(['sandbox', 'live']) }),
  z.object({ action: z.literal('diagnose_order'), order_id: z.string().uuid() }),
  z.object({ action: z.literal('notify'), order_id: z.string().uuid(), transaction_id: z.string().min(1).max(128), amount_ils: z.union([z.number(), z.string().max(32)]).optional(), status: z.union([z.number(), z.string().max(32)]).optional(), process_id: z.string().max(128).optional(), invoice_url: z.string().url().max(1000).optional(), invoice_number: z.string().max(64).optional() }),
  z.object({ action: z.literal('auto_topup_run') }),
]);

// This is a Make scenario contract, not a raw Grow API payload. The scenario
// handles Grow connection/OTP, creation, status retrieval and acknowledgment.
const callMake = callGrowMake;
// Grow reports success as status 1 (request) or statusCode 2 (paid); Make may relay either.
function growNotifyPaid(status: unknown) {
  return ['1', '2', 'approved', 'paid', 'success'].includes(String(status ?? '').trim().toLowerCase());
}
function growNotifyAmount(value: unknown) {
  const amount = Number(String(value ?? '').replace(/[^\d.]/g, ''));
  return Number.isFinite(amount) && amount > 0 ? Math.round(amount * 100) / 100 : NaN;
}
const httpsUrl = (value: unknown) => typeof value === 'string' && /^https:\/\//.test(value) && value.length <= 1000 ? value : null;

/** Stores the invoice link Make passes with the notification, or reads it from Make's optional `invoice` route. */
async function saveInvoice(admin: ReturnType<typeof adminClient>, order: { id: string; environment: string; invoice_url?: string | null }, body: { transaction_id: string; invoice_url?: string; invoice_number?: string }) {
  let url = httpsUrl(body.invoice_url);
  let number = body.invoice_number ?? null;
  if (!url && !order.invoice_url) {
    const found = await callMake(order.environment, { action: 'invoice', order_id: order.id, transaction_id: body.transaction_id }, 8000).catch(() => null) as Record<string, unknown> | null;
    if (found && found.order_id === order.id) { url = httpsUrl(found.invoice_url); number = typeof found.invoice_number === 'string' ? found.invoice_number.slice(0, 64) : number; }
  }
  if (url) await admin.from('grow_payment_orders').update({ invoice_url: url, invoice_number: number }).eq('id', order.id);
}

/**
 * Opt-in automatic top-up: when the balance is under the customer's threshold, charge the saved card through
 * Make's `charge_saved_card` route. Credits arrive only through the same verified notify path as any payment.
 */
async function runAutoTopup(admin: ReturnType<typeof adminClient>, caller: { userId: string; token: string }, settings: Record<string, any> | null, makeReady: boolean) {
  const { data: auto } = await admin.from('wallet_auto_topup').select('*').eq('user_id', caller.userId).maybeSingle();
  if (!auto?.enabled) return { started: false, reason: 'disabled' };
  const last = Date.parse(auto.last_attempt_at ?? '') || 0;
  if (Date.now() - last < 30 * 60 * 1000) return { started: false, reason: 'recent_attempt' };
  const { data: card } = await admin.from('grow_saved_cards').select('vault_reference,order_id').eq('workspace_owner_id', caller.userId).is('revoked_at', null).maybeSingle();
  if (!card) return { started: false, reason: 'no_saved_card' };
  const scoped = createClient(Deno.env.get('SUPABASE_URL') ?? '', Deno.env.get('SUPABASE_ANON_KEY') ?? '', { global: { headers: { Authorization: `Bearer ${caller.token}` } } });
  const wallet = await scoped.rpc('get_my_wallet');
  const balance = Number((wallet.data as { balance_ils?: number } | null)?.balance_ils ?? NaN);
  if (!Number.isFinite(balance) || balance > Number(auto.threshold_ils)) return { started: false, reason: 'balance_ok' };
  const mark = (status: string) => admin.from('wallet_auto_topup').update({ last_attempt_at: new Date().toISOString(), last_status: status, updated_at: new Date().toISOString() }).eq('user_id', caller.userId);
  if (settings?.enabled !== true || !makeReady || !Deno.env.get('GROW_MAKE_NOTIFY_SECRET')) { await mark('not_available'); return { started: false, reason: 'not_available' }; }
  const amount = Number(auto.amount_ils);
  if (!validWalletPackage(amount)) { await mark('invalid_amount'); return { started: false, reason: 'invalid_amount' }; }
  const { data: order, error } = await admin.from('grow_payment_orders').insert({ user_id: caller.userId, workspace_owner_id: caller.userId, purpose: 'wallet_topup', environment: 'live', amount_ils: amount, duration_days: 1, title: 'טעינה אוטומטית לארנק TORAFF', benefits: '', payment_method: 'card', card_mandate: false, auto_topup: true }).select('id').single();
  if (error || !order) { await mark('order_failed'); return { started: false, reason: 'order_failed' }; }
  await mark('charging');
  const pkg = walletPackage(amount, await creditRate(admin));
  const result = await callMake('live', { action: 'charge_saved_card', order_id: order.id, customer_id: caller.userId, vault_reference: card.vault_reference, amount_ils: amount, currency: 'ILS', title: 'טעינה אוטומטית לארנק TORAFF', package_name: `חבילת ${pkg.credits} קרדיטים`, credits: pkg.credits }, 30000).catch(e => ({ error: e instanceof Error ? e.message : 'unknown' })) as Record<string, unknown>;
  // Make must confirm it accepted this exact order. The charge itself is credited only by the verified notification.
  if (result?.accepted !== true || result?.order_id !== order.id) { await mark(String(result?.error ?? '').startsWith('make_') ? 'not_available' : 'charge_not_confirmed'); return { started: false, reason: 'charge_not_confirmed' }; }
  return { started: true, order_id: order.id };
}

async function creditRate(admin: ReturnType<typeof adminClient>) {
  const { data } = await admin.from('credit_conversion_settings').select('*').limit(1).maybeSingle();
  const r = Number((data as Record<string, unknown> | null)?.credits_per_ils ?? 4);
  return Number.isFinite(r) && r > 0 ? r : 4;
}

/** Saves a phone/email the buyer added or changed during checkout to their own profile. */
async function syncCustomerContact(admin: ReturnType<typeof adminClient>, userId: string, phone: string, email?: string) {
  try {
    const { data } = await admin.from('profiles').select('phone,email').eq('id', userId).maybeSingle();
    if (!data) return;
    const normalized = `972${phone.slice(1)}`;
    const patch: Record<string, string> = {};
    if (data.phone !== normalized) patch.phone = normalized;
    const mail = email?.trim().toLowerCase();
    if (mail && z.string().email().safeParse(mail).success && (data.email ?? '').toLowerCase() !== mail) patch.email = mail;
    if (Object.keys(patch).length) await admin.from('profiles').update(patch).eq('id', userId);
  } catch (e) { console.error('[grow-payments] contact sync failed', e instanceof Error ? e.message : 'unknown'); }
}

type DiagnoseStep = { step: string; ok: boolean; detail: string };
/**
 * Runs the payment path of one environment in order and stops at the first failure.
 * A payment link is created only in sandbox, as a 1 ILS diagnostic order; live never creates a link here.
 */
async function diagnose(admin: ReturnType<typeof adminClient>, environment: 'sandbox' | 'live', userId: string): Promise<DiagnoseStep[]> {
  const steps: DiagnoseStep[] = [];
  const reason = (e: unknown) => e instanceof Error && /^make_/.test(e.message) ? e.message : 'make_network';
  const { url } = await growMakeTarget(environment);
  steps.push({ step: 'webhook', ok: !!url, detail: url ? new URL(url).hostname : 'make_not_configured' });
  const secret = Boolean(Deno.env.get('GROW_MAKE_NOTIFY_SECRET'));
  steps.push({ step: 'notify_secret', ok: secret, detail: secret ? 'ok' : 'missing_GROW_MAKE_NOTIFY_SECRET' });
  if (!url) return steps;
  try {
    const result = await callGrowMake(environment, { action: 'test', environment, sent_at: new Date().toISOString() }, 15000);
    const ok = result?.connected === true && (result?.environment === undefined || result?.environment === environment);
    steps.push({ step: 'test', ok, detail: ok ? 'connected' : result?.environment && result.environment !== environment ? `make_environment_mismatch:${String(result.environment).slice(0, 20)}` : 'make_not_connected' });
    if (!ok) return steps;
  } catch (e) { steps.push({ step: 'test', ok: false, detail: reason(e) }); return steps; }
  try {
    const raw = await callGrowMake(environment, { action: 'capabilities', environment }, 20000);
    const methods = normalizeCapabilities(raw);
    steps.push({ step: 'capabilities', ok: !!methods, detail: methods ? methods.map(m => m.id).join(',') : `no_methods:${describeMakeResponse(raw)}` });
  } catch (e) { steps.push({ step: 'capabilities', ok: false, detail: reason(e) }); return steps; }
  if (environment !== 'sandbox') { steps.push({ step: 'create', ok: true, detail: 'skipped_live' }); return steps; }
  const { data: order, error } = await admin.from('grow_payment_orders').insert({ user_id: userId, workspace_owner_id: null, purpose: 'quick_charge', environment, amount_ils: 1, duration_days: 1, title: 'בדיקת מסלול תשלום', benefits: '', customer_phone: '0500000000', payment_method: 'card' }).select('id').single();
  if (error || !order) { steps.push({ step: 'create', ok: false, detail: 'order_creation_failed' }); return steps; }
  try {
    const result = await callGrowMake(environment, { action: 'create', order_id: order.id, purpose: 'quick_charge', environment, amount_ils: 1, vat_included: true, currency: 'ILS', title: 'בדיקת מסלול תשלום', full_name: 'בדיקת מערכת', phone: '0500000000', payment_method: 'card', sending_mode: 'none', payment_type: 'payments', charge_type: 'regular charge', success_url: `${Deno.env.get('PUBLIC_SITE_URL') ?? 'https://toraff.co.il'}/super-admin?section=finance` });
    const paymentUrl = extractGrowPaymentUrl(result);
    if (paymentUrl) await admin.from('grow_payment_orders').update({ status: 'link_ready', payment_url: paymentUrl }).eq('id', order.id).eq('status', 'pending');
    steps.push({ step: 'create', ok: !!paymentUrl, detail: paymentUrl ? new URL(paymentUrl).hostname : `invalid_payment_url:${describeMakeResponse(result)}` });
    if (paymentUrl) steps.push({ step: 'payment_url', ok: true, detail: paymentUrl }, { step: 'order', ok: true, detail: order.id });
  } catch (e) { steps.push({ step: 'create', ok: false, detail: reason(e) }); }
  return steps;
}

Deno.serve(async req => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return json({ error: 'method_not_allowed' }, 405);
  let stage = 'validate';
  try {
    const parsed = schema.safeParse(await req.json().catch(() => null));
    if (!parsed.success) return json({ error: 'invalid_request', details: parsed.error.flatten() }, 400);
    const body = parsed.data;
    const admin = adminClient();
    if (body.action === 'notify') {
      // Make authenticates to TORAFF using a separate shared secret; no JWT or
      // browser redirect is accepted as payment proof.
      const expected = Deno.env.get('GROW_MAKE_NOTIFY_SECRET') ?? '';
      if (!expected || !safeEqual(req.headers.get('x-grow-notify-secret') ?? '', expected)) return json({ error: 'unauthorized' }, 401);
      const { data: order, error } = await admin.from('grow_payment_orders').select('*').eq('id', body.order_id).single();
      if (error || !order) return json({ error: 'order_not_found' }, 404);
      stage = 'verify_payment';
      // Independent provider readback through Make, never trust notification amounts.
      // Prefer an independent readback through Make's verify route. When the
      // scenario has none, fall back to the authenticated notification itself:
      // it must carry a success status and exactly the order amount.
      const readback = await callMake(order.environment, { action: 'verify', order_id: order.id, transaction_id: body.transaction_id }, 10000).catch(() => null);
      const verified = z.object({ paid: z.literal(true), order_id: z.string().uuid(), transaction_id: z.string(), amount_ils: z.number(), currency: z.literal('ILS'), environment: z.enum(['live','sandbox']) }).safeParse(readback);
      if (verified.success) {
        if (verified.data.order_id !== order.id || verified.data.transaction_id !== body.transaction_id || verified.data.amount_ils !== Number(order.amount_ils) || verified.data.environment !== order.environment) return json({ error: 'payment_not_verified' }, 409);
      } else if (!growNotifyPaid(body.status) || growNotifyAmount(body.amount_ils) !== Number(order.amount_ils)) {
        return json({ error: 'payment_not_verified' }, 409);
      }
      const paidAmount = Number(order.amount_ils);
      const renewal = order.purpose === 'personal_whatsapp' && order.status === 'paid' && order.transaction_id !== body.transaction_id;
      const { data: completed, error: completeError } = await admin.rpc(renewal ? 'complete_grow_renewal' : 'complete_grow_payment', { _order_id: order.id, _transaction_id: body.transaction_id, _amount_ils: paidAmount, _environment: order.environment });
      if (completeError) return json({ error: renewal ? 'renewal_completion_failed' : 'payment_completion_failed' }, 409);
      if (!renewal && canSaveGrowCard({ ...order, status: 'paid' })) {
        stage = 'save_card_reference';
        // The actual card token remains in Grow/Make's vault. Only a scoped
        // opaque lookup reference and display metadata enter TORAFF.
        const card = z.object({ order_id: z.string().uuid(), customer_id: z.string().uuid(), environment: z.literal('live'), vault_reference: z.string().min(1).max(200), last4: z.string().regex(/^\d{4}$/), brand: z.string().max(30) }).safeParse(await callMake(order.environment, { action: 'card_reference', order_id: order.id, customer_id: order.user_id }));
        if (!card.success || card.data.order_id !== order.id || card.data.customer_id !== order.user_id) return json({ error: 'card_reference_not_verified', recorded: true }, 502);
        const { error: cardError } = await admin.rpc('save_grow_card_reference', { _order_id: order.id, _reference: card.data.vault_reference, _last4: card.data.last4, _brand: card.data.brand });
        if (cardError) return json({ error: 'card_reference_save_failed', recorded: true }, 502);
      }
      if (!renewal && order.purpose === 'personal_whatsapp') {
        stage = 'personal_whatsapp_request';
        await notifyPersonalWhatsAppRequest(admin, order.id).catch(e => console.error('[grow-payments] personal_wa_notify', e instanceof Error ? e.message : 'unknown'));
      }
      await deliverPaymentSms(admin, typeof completed?.order_id === 'string' ? completed.order_id : order.id);
      stage = 'invoice';
      // Grow issues the tax invoice receipt itself. Keep its link so the customer can open and print it from the wallet.
      await saveInvoice(admin, order, body).catch(e => console.error('[grow-payments] invoice', e instanceof Error ? e.message : 'unknown'));
      stage = 'acknowledge';
      // Approval is best effort: the payment is already recorded, and a repeated
      // notification is idempotent.
      const acknowledged = await callMake(order.environment, { action: 'approve', order_id: order.id, transaction_id: body.transaction_id, process_id: body.process_id ?? '' }, 10000).catch(() => null);
      if (acknowledged?.approved !== true) console.warn('[grow-payments] approve route missing or failed');
      return json(completed);
    }
    const caller = await requireCaller(req, ['user']);
    if (caller instanceof Response) return caller;
    if (caller.kind !== 'user') return json({ error: 'unauthorized' }, 401);
    const superAdmin = await isSuperAdmin(caller.userId, admin);
    if ((body.action === 'status' || body.action === 'test') && !superAdmin) return json({ error: 'forbidden' }, 403);
    const { data: settings, error: settingsError } = await admin.from('grow_payment_settings').select('*').eq('id', true).maybeSingle();
    if (settingsError) return json({ error: 'settings_unavailable' }, 503);
    const environment = settings?.environment ?? 'sandbox';
    const makeReady = await growMakeReady(environment);
    if (body.action === 'auto_topup_run') return json(await runAutoTopup(admin, caller, settings, makeReady));
    if (body.action === 'topup_offer') {
      const ready = settings?.enabled === true && makeReady;
      return json({ available: Boolean(ready), environment, methods: ready ? await capabilities(environment) : [] });
    }
    if (body.action === 'offer') {
      const ready = settings && growConfigurationReady(settings) && makeReady;
      return json({ offer: ready ? { title: settings.subscription_title, benefits: settings.benefits, duration_days: settings.duration_days, amount_ils: GROW_SUBSCRIPTION_AMOUNT_ILS, environment, methods: await capabilities(environment) } : null });
    }
    if (body.action === 'developer_offer') {
      const ready = settings?.enabled === true && makeReady;
      const plan = developerPlanQuote();
      return json({ offer: { plan_code: plan.planCode, title: plan.title, benefits: plan.benefits, duration_days: plan.durationDays, base_amount_ils: plan.baseAmountIls, regular_amount_ils: plan.regularAmountIls, vat_rate: plan.vatRate, vat_amount_ils: plan.vatAmountIls, amount_ils: plan.totalAmountIls, environment, methods: ready ? await capabilities(environment) : [] } });
    }
    if (body.action === 'personal_wa_offer') {
      const ready = settings?.enabled === true && environment === 'live' && makeReady;
      return json({ available: Boolean(ready), amount_ils: PERSONAL_WA_AMOUNT_ILS, methods: ready ? (await capabilities(environment)).filter(m => m.id === 'card') : [] });
    }
    if (body.action === 'personal_wa_create') {
      const ready = settings?.enabled === true && environment === 'live' && makeReady;
      if (!ready) return json({ error: 'personal_whatsapp_payment_not_configured' }, 409);
      const method = (await capabilities(environment)).find(m => m.id === 'card');
      if (!method) return json({ error: 'payment_method_unavailable' }, 409);
      for (const field of method.fields) {
        const value = (body as Record<string, string | undefined>)[field];
        if (!value?.trim() || (field === 'email' && !z.string().email().safeParse(value).success) || (field === 'national_id' && !/^\d{9}$/.test(value)) || (field === 'full_name' && value.trim().split(/\s+/).length < 2)) return json({ error: 'invalid_customer_field', field }, 400);
      }
      const owner = caller.userId;
      let additional: { id: string } | null = null;
      if (body.connection_id) {
        const { data, error } = await admin.from('personal_whatsapp_accounts').select('id').eq('id', body.connection_id).eq('workspace_owner_id', owner).maybeSingle();
        if (error || !data) return json({ error: 'personal_account_not_found' }, 404);
        additional = data;
      }
      let activeQuery = admin.from('grow_subscription_entitlements').select('order_id').eq('user_id', caller.userId).eq('workspace_owner_id', owner).eq('plan_code', 'personal_whatsapp_monthly').gt('expires_at', new Date().toISOString()).limit(1);
      activeQuery = additional ? activeQuery.eq('personal_account_id', additional.id) : activeQuery.is('personal_account_id', null);
      const { data: active } = await activeQuery;
      if (active?.length) return json({ error: 'subscription_already_active' }, 409);
      stage = 'create_order';
      const title = additional ? 'חשבון וואטסאפ אישי נוסף בTORAFF, מנוי חודשי' : 'וואטסאפ אישי בTORAFF, מנוי חודשי';
      const { data: order, error } = await admin.from('grow_payment_orders').insert({ user_id: caller.userId, workspace_owner_id: owner, purpose: 'personal_whatsapp', environment, amount_ils: PERSONAL_WA_AMOUNT_ILS, duration_days: 30, title, benefits: additional ? 'חשבון וואטסאפ אישי נוסף ללא תקופת ניסיון' : 'שליחת הודעות מהמספר האישי', customer_phone: body.phone, payment_method: 'card', card_mandate: true, mandate_at: new Date().toISOString(), plan_code: 'personal_whatsapp_monthly', terms_accepted_at: new Date().toISOString(), personal_account_id: additional?.id ?? null }).select('id').single();
      if (error || !order) return json({ error: 'order_creation_failed' }, 503);
      const { error: reqError } = await admin.from('personal_whatsapp_requests').insert({ user_id: caller.userId, workspace_owner_id: owner, phone: '', order_id: order.id, personal_account_id: additional?.id ?? null });
      if (reqError) return json({ error: 'request_creation_failed' }, 503);
      stage = 'create_link';
      const customer = Object.fromEntries(method.fields.map(field => [field, (body as Record<string, string | undefined>)[field]]));
      const result = await callMake(environment, { action: 'create', order_id: order.id, purpose: 'personal_whatsapp', personal_account_id: additional?.id ?? null, environment, amount_ils: PERSONAL_WA_AMOUNT_ILS, vat_included: true, currency: 'ILS', title, ...customer, phone: body.phone, payment_method: 'card', save_card_token: true, recurring: { interval: 'month', interval_count: 1, amount_ils: PERSONAL_WA_AMOUNT_ILS }, sending_mode: settings?.sending_mode ?? 'none', payment_type: 'payments', charge_type: 'recurring', plan_code: 'personal_whatsapp_monthly', success_url: personalWaPaymentSuccessUrl(Deno.env.get('PUBLIC_SITE_URL') ?? 'https://toraff.co.il', additional?.id) });
      result.payment_url = extractGrowPaymentUrl(result);
      if (!result.payment_url) { console.error('[grow-payments] no payment url', describeMakeResponse(result)); throw new Error('invalid_payment_url'); }
      const providerSubscriptionId = typeof result.recurring_id === 'string' ? result.recurring_id.slice(0, 200) : typeof result.subscription_id === 'string' ? result.subscription_id.slice(0, 200) : null;
      await admin.from('grow_payment_orders').update({ status: 'link_ready', payment_url: result.payment_url, provider_subscription_id: providerSubscriptionId }).eq('id', order.id).eq('status', 'pending');
      if (additional && providerSubscriptionId) await admin.from('personal_whatsapp_accounts').update({ provider_subscription_id: providerSubscriptionId, updated_at: new Date().toISOString() }).eq('id', additional.id).eq('workspace_owner_id', owner);
      return json({ order_id: order.id, payment_url: result.payment_url });
    }
    if (body.action === 'personal_wa_cancel') {
      if (environment !== 'live' || !makeReady) return json({ error: 'personal_whatsapp_payment_not_configured' }, 409);
      const { data: account, error: accountError } = await admin.from('personal_whatsapp_accounts').select('id,provider_subscription_id,billing_cancelled_at').eq('id', body.connection_id).eq('workspace_owner_id', caller.userId).maybeSingle();
      if (accountError || !account) return json({ error: 'personal_account_not_found' }, 404);
      if (account.billing_cancelled_at) return json({ ok: true, cancelled: true, duplicate: true });
      const { data: entitlement, error: entitlementError } = await admin.from('grow_subscription_entitlements').select('order_id,auto_renew,cancelled_at').eq('personal_account_id', account.id).eq('user_id', caller.userId).order('expires_at', { ascending: false }).limit(1).maybeSingle();
      if (entitlementError || !entitlement) return json({ error: 'subscription_not_found' }, 404);
      if (entitlement.cancelled_at || !entitlement.auto_renew) return json({ ok: true, cancelled: true, duplicate: true });
      const { data: paidOrder, error: orderError } = await admin.from('grow_payment_orders').select('id,parent_order_id,environment,provider_subscription_id').eq('id', entitlement.order_id).single();
      if (orderError || !paidOrder) return json({ error: 'subscription_not_found' }, 404);
      const rootId = paidOrder.parent_order_id ?? paidOrder.id;
      const cancellation = await callMake(paidOrder.environment, { action: 'cancel_recurring', order_id: rootId, personal_account_id: account.id, provider_subscription_id: account.provider_subscription_id ?? paidOrder.provider_subscription_id });
      if (cancellation?.cancelled !== true || cancellation?.order_id !== rootId) return json({ error: 'recurring_cancellation_not_confirmed' }, 502);
      const { data: cancelled, error: cancelError } = await admin.rpc('cancel_personal_wa_additional_billing', { _owner: caller.userId, _account: account.id });
      if (cancelError || !cancelled) return json({ error: 'cancellation_save_failed' }, 503);
      return json({ ok: true, cancelled: true });
    }
    if (body.action === 'personal_wa_cancel_code') {
      const { data: prev } = await admin.from('personal_wa_cancel_codes').select('sent_at').eq('user_id', caller.userId).maybeSingle();
      if (prev && Date.now() - new Date(prev.sent_at).getTime() < 60_000) return json({ error: 'code_recently_sent' }, 429);
      const { data: profile } = await admin.from('profiles').select('phone').eq('id', caller.userId).maybeSingle();
      const phone = String(profile?.phone ?? '').trim();
      if (!phone) return json({ error: 'no_phone' }, 409);
      const code = String(crypto.getRandomValues(new Uint32Array(1))[0] % 1_000_000).padStart(6, '0');
      const { error: saveError } = await admin.from('personal_wa_cancel_codes').upsert({ user_id: caller.userId, code_hash: await cancelCodeHash(caller.userId, code), sent_at: new Date().toISOString(), expires_at: new Date(Date.now() + 10 * 60_000).toISOString(), attempts: 0 });
      if (saveError) return json({ error: 'code_save_failed' }, 503);
      const sent = await sendSms019(admin, phone, `קוד האימות לביטול הוואטסאפ האישי: ${code}\nהקוד בתוקף 10 דקות. אם לא ביקשת לבטל, אפשר להתעלם.`, null, 'authentication');
      if (!sent.ok) return json({ error: 'sms_failed' }, 502);
      return json({ ok: true, phone_tail: phone.replace(/\D/g, '').slice(-3) });
    }
    if (body.action === 'personal_wa_cancel_verify') {
      const { data: row } = await admin.from('personal_wa_cancel_codes').select('code_hash,expires_at,attempts').eq('user_id', caller.userId).maybeSingle();
      if (!row || new Date(row.expires_at).getTime() < Date.now()) return json({ error: 'code_expired' }, 410);
      if (row.attempts >= 5) return json({ error: 'too_many_attempts' }, 429);
      if (!safeEqual(row.code_hash, await cancelCodeHash(caller.userId, body.code))) {
        await admin.from('personal_wa_cancel_codes').update({ attempts: row.attempts + 1 }).eq('user_id', caller.userId);
        return json({ error: 'wrong_code' }, 400);
      }
      // Stop the monthly renewal first; nothing is marked cancelled unless the payment side confirmed it.
      const { data: entitlement } = await admin.from('grow_subscription_entitlements').select('order_id,auto_renew,cancelled_at').eq('user_id', caller.userId).eq('plan_code', 'personal_whatsapp_monthly').is('personal_account_id', null).is('cancelled_at', null).order('expires_at', { ascending: false }).limit(1).maybeSingle();
      if (entitlement?.auto_renew) {
        const { data: paidOrder } = await admin.from('grow_payment_orders').select('id,parent_order_id,environment,provider_subscription_id').eq('id', entitlement.order_id).maybeSingle();
        if (paidOrder) {
          const rootId = paidOrder.parent_order_id ?? paidOrder.id;
          const cancellation = await callMake(paidOrder.environment, { action: 'cancel_recurring', order_id: rootId, provider_subscription_id: paidOrder.provider_subscription_id ?? '' }, 15000).catch(() => null) as Record<string, unknown> | null;
          if (cancellation?.cancelled !== true || cancellation?.order_id !== rootId) return json({ error: 'recurring_cancellation_not_confirmed' }, 502);
        }
      }
      if (entitlement) await admin.from('grow_subscription_entitlements').update({ auto_renew: false, cancelled_at: new Date().toISOString() }).eq('order_id', entitlement.order_id).eq('user_id', caller.userId);
      await admin.from('personal_wa_cancel_codes').delete().eq('user_id', caller.userId);
      return json({ ok: true, verified: true });
    }
    if (body.action === 'diagnose') {
      if (!superAdmin) return json({ error: 'forbidden' }, 403);
      return json({ environment: body.environment, active: environment === body.environment, steps: await diagnose(admin, body.environment, caller.userId) });
    }
    if (body.action === 'diagnose_order') {
      // After paying the sandbox test link with a test card, this shows whether Make's notify, verify and approve completed.
      if (!superAdmin) return json({ error: 'forbidden' }, 403);
      const { data: order } = await admin.from('grow_payment_orders').select('status,transaction_id,environment').eq('id', body.order_id).eq('user_id', caller.userId).maybeSingle();
      return json(order ? { status: order.status, paid: order.status === 'paid', transaction: Boolean(order.transaction_id), environment: order.environment } : { error: 'order_not_found' });
    }
    if (body.action === 'status') return json({ configured: Boolean((await growMakeTarget(environment)).url), notify_ready: Boolean(Deno.env.get('GROW_MAKE_NOTIFY_SECRET')), environment, terms_ready: growConfigurationReady(settings ?? {}) });
    if (body.action === 'test') {
      stage = 'test_connection';
      const { url } = await growMakeTarget(environment);
      if (!url) return json({ connected: false, environment, reason: 'make_not_configured' });
      const started = Date.now();
      try {
        const result = await callMake(environment, { action: 'test', environment, sent_at: new Date().toISOString() }, 15000);
        const ok = result?.connected === true && (result?.environment === undefined || result?.environment === environment);
        return json({ connected: ok, environment, reason: ok ? null : result?.environment && result.environment !== environment ? 'make_environment_mismatch' : 'make_not_connected', ms: Date.now() - started, response_status: typeof result?.status === 'string' ? String(result.status).slice(0, 80) : null });
      } catch (e) {
        return json({ connected: false, environment, reason: e instanceof Error && /^make_/.test(e.message) ? e.message : 'make_network', ms: Date.now() - started });
      }
    }
    if (body.action === 'quick_charge') {
      // Super Admin one-off charge. Card details are entered only on Grow's hosted checkout.
      if (!superAdmin) return json({ error: 'forbidden' }, 403);
      const amount = Number(body.amount_ils);
      if (!Number.isFinite(amount) || amount < 1 || amount > 100000 || Math.round(amount * 100) !== amount * 100) return json({ error: 'invalid_amount' }, 400);
      const phone = String(body.phone ?? '');
      if (!/^05\d{8}$/.test(phone)) return json({ error: 'invalid_customer_field', field: 'phone' }, 400);
      const fullName = String(body.full_name ?? '').trim().slice(0, 120);
      const title = String(body.title ?? '').trim().slice(0, 150) || 'חיוב TORAFF';
      if (!makeReady) return json({ error: 'payment_not_configured' }, 409);
      stage = 'create_order';
      const { data: order, error } = await admin.from('grow_payment_orders').insert({ user_id: caller.userId, workspace_owner_id: null, purpose: 'quick_charge', environment, amount_ils: amount, duration_days: 1, title, benefits: '', customer_phone: phone, payment_method: 'card' }).select('id').single();
      if (error || !order) return json({ error: 'order_creation_failed' }, 503);
      stage = 'create_link';
      const result = await callMake(environment, { action: 'create', order_id: order.id, purpose: 'quick_charge', environment, amount_ils: amount, vat_included: true, currency: 'ILS', title, full_name: fullName, phone, payment_method: 'card', sending_mode: settings?.sending_mode ?? 'none', payment_type: 'payments', charge_type: 'regular charge', success_url: `${Deno.env.get('PUBLIC_SITE_URL') ?? 'https://toraff.co.il'}/super-admin?section=finance` });
      result.payment_url = extractGrowPaymentUrl(result);
      if (!result.payment_url) { console.error('[grow-payments] no payment url', describeMakeResponse(result)); throw new Error('invalid_payment_url'); }
      await admin.from('grow_payment_orders').update({ status: 'link_ready', payment_url: result.payment_url }).eq('id', order.id).eq('status', 'pending');
      return json({ order_id: order.id, payment_url: result.payment_url, environment });
    }
    if (body.action !== 'create' && body.action !== 'topup_create' && body.action !== 'developer_create') return json({ error: 'invalid_action' }, 400);
    const isTopup = body.action === 'topup_create';
    const isDeveloper = body.action === 'developer_create';
    const plan = developerPlanQuote();
    const invalidSettings = isTopup ? settings?.enabled !== true : isDeveloper ? settings?.enabled !== true : !growConfigurationReady(settings ?? {});
    if (!settings || invalidSettings || !Deno.env.get('GROW_MAKE_NOTIFY_SECRET') || !makeReady) return json({ error: isTopup ? 'wallet_payment_not_configured' : isDeveloper ? 'developer_subscription_not_configured' : 'subscription_not_configured' }, 409);
    const method = (await capabilities(environment)).find(m => m.id === body.payment_method);
    if (!method) return json({ error: 'payment_method_unavailable' }, 409);
    for (const field of method.fields) {
      const value = body[field];
      if (!value?.trim() || (field === 'email' && !z.string().email().safeParse(value).success) || (field === 'national_id' && !/^\d{9}$/.test(value)) || (field === 'full_name' && value.trim().split(/\s+/).length < 2)) return json({ error: 'invalid_customer_field', field }, 400);
    }
    stage = 'create_order';
    let owner: string | null = null;
    if (isTopup || isDeveloper) {
      const scoped = createClient(Deno.env.get('SUPABASE_URL') ?? '', Deno.env.get('SUPABASE_ANON_KEY') ?? '', { global: { headers: { Authorization: `Bearer ${caller.token}` } } });
      const result = await scoped.rpc('current_workspace_owner');
      if (result.error || !result.data) return json({ error: 'workspace_required' }, 403);
      owner = result.data;
    }
    if (isDeveloper && owner !== caller.userId) return json({ error: 'developer_self_workspace_required' }, 403);
    if (isDeveloper) {
      const { data: existing, error: existingError } = await admin.from('grow_subscription_entitlements').select('order_id').eq('user_id', caller.userId).eq('workspace_owner_id', owner).eq('plan_code', plan.planCode).gt('expires_at', new Date().toISOString()).limit(1);
      if (existingError) return json({ error: 'subscription_status_unavailable' }, 503);
      if (existing?.length) return json({ error: 'subscription_already_active' }, 409);
    }
    const amount = isTopup ? body.amount_ils : isDeveloper ? plan.totalAmountIls : GROW_SUBSCRIPTION_AMOUNT_ILS;
    const title = isTopup ? 'טעינת ארנק TORAFF' : isDeveloper ? plan.title : settings.subscription_title;
    const purpose = isTopup ? 'wallet_topup' : isDeveloper ? 'developer_subscription' : 'subscription';
    const cardMandate = body.action === 'create' && body.payment_method === 'card' && body.card_mandate;
    const { data: order, error } = await admin.from('grow_payment_orders').insert({ user_id: caller.userId, workspace_owner_id: owner, purpose, environment, amount_ils: amount, duration_days: isTopup ? 1 : isDeveloper ? plan.durationDays : settings.duration_days, title, benefits: isTopup ? '' : isDeveloper ? plan.benefits : settings.benefits, customer_phone: body.phone, payment_method: body.payment_method, card_mandate: cardMandate, mandate_at: cardMandate ? new Date().toISOString() : null, plan_code: isDeveloper ? plan.planCode : null, base_amount_ils: isDeveloper ? plan.baseAmountIls : null, vat_amount_ils: isDeveloper ? plan.vatAmountIls : null, terms_accepted_at: isDeveloper ? new Date().toISOString() : null }).select('id').single();
    if (error || !order) return json({ error: 'order_creation_failed' }, 503);
    try {
      stage = 'create_link';
      const customer = Object.fromEntries(method.fields.map(field => [field, body[field]]));
      const pkg = isTopup ? walletPackage(amount, await creditRate(admin)) : null;
      const result = await callMake(environment, { action: 'create', order_id: order.id, user_id: caller.userId, purpose, environment, amount_ils: amount, amount, currency: 'ILS', title, package_name: isTopup ? `חבילת ${pkg!.credits} קרדיטים` : title, ...(isTopup ? { credits: pkg!.credits, bonus_percent: pkg!.percent } : {}), fullName: body.full_name, email: body.email ?? '', ...customer, phone: body.phone, payment_method: body.payment_method, save_card_token: cardMandate, sending_mode: settings.sending_mode, payment_type: 'payments', charge_type: 'regular charge', ...(isDeveloper ? { plan_code: plan.planCode, base_amount_ils: plan.baseAmountIls, vat_amount_ils: plan.vatAmountIls, vat_rate: plan.vatRate, first_month: true } : {}), success_url: `${Deno.env.get('PUBLIC_SITE_URL') ?? 'https://toraff.co.il'}${isDeveloper ? '/developer-dashboard?checkout=1' : '/wallet'}` });
      const paymentUrl = extractGrowPaymentUrl(result);
      if (!paymentUrl) { console.error('[grow-payments] no payment url', describeMakeResponse(result)); throw new Error('invalid_payment_url'); }
      if (isTopup) await syncCustomerContact(admin, caller.userId, body.phone, body.email);
      const { error: saveError } = await admin.from('grow_payment_orders').update({ status: 'link_ready', payment_url: paymentUrl }).eq('id', order.id).eq('status', 'pending');
      if (saveError) throw new Error('payment_link_save_failed');
      return json({ order_id: order.id, payment_url: paymentUrl, environment });
    } catch (e) {
      // A timed-out Make call may still create the link. Keep the order payable
      // so a later independently verified provider notification can complete it.
      throw e;
    }
  } catch (e) {
    const message = e instanceof Error ? e.message : 'unknown';
    const safe = /^(make_|invalid_payment_url|payment_link_save_failed)/.test(message) ? message : 'payment_service_unavailable';
    console.error('[grow-payments]', stage, safe);
    return json({ error: safe, stage }, 502);
  }
});
