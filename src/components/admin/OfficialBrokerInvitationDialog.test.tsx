import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, expect, it, vi } from 'vitest';
import { OfficialBrokerInvitationDialog, OfficialBrokerInvitationPanel } from './OfficialBrokerInvitationDialog';
const state = vi.hoisted(() => ({ invoke: vi.fn(), restart: vi.fn(), toastSuccess: vi.fn(), toastError: vi.fn(), status: 'APPROVED', eligible: true, canSend: true }));
vi.mock('@tanstack/react-start', () => ({ useServerFn: (fn: unknown) => fn }));
vi.mock('sonner', () => ({ toast: { success: state.toastSuccess, error: state.toastError, info: vi.fn() } }));
vi.mock('@/lib/brokerInvitationRestart.functions', () => ({ restartBrokerInvitation: state.restart }));
vi.mock('@/hooks/useSuperAdminGate', () => ({ useSuperAdminGate: () => ({ enabled: true, uid: 'admin' }) }));
vi.mock('@/integrations/supabase/client', () => ({ supabase: { functions: { invoke: state.invoke }, rpc: async () => ({ data: { stage: 'not_invited', pending_properties: 2 }, error: null }) } }));
vi.mock('@/lib/officialWa', () => ({ getOfficialWaNumber: async () => '972537983832', OFFICIAL_WABA_PHONE: '972537983832' }));
vi.mock('@/hooks/useCampaignPricing', () => ({ useCampaignPricing: () => ({ data: [{ action_key: 'whatsapp_marketing', price_agorot: 100 }] }) }));
vi.mock('./InvitationAttachmentPicker', () => ({ InvitationAttachmentPicker: () => null }));
afterEach(() => { cleanup(); state.invoke.mockReset(); state.restart.mockReset(); state.toastSuccess.mockReset(); state.toastError.mockReset(); state.status = 'APPROVED'; state.eligible = true; state.canSend = true; });
function mockInvocations() {
  state.invoke.mockImplementation((_name, { body }) => {
    if (body.action === 'whatsapp_eligibility') return Promise.resolve({ data: { eligible: state.eligible, can_send: state.canSend, reason: state.canSend ? '' : 'already active' }, error: null });
    if (body.action === 'register') state.status = 'PENDING';
    if (body.action === 'send') return Promise.resolve({ data: { success: true, status: 'accepted', message_id: 'wamid.test' }, error: null });
    return Promise.resolve({ data: { status: state.status, can_send: state.canSend, demo_link: 'https://toraff.co.il/demo/broker' }, error: null });
  });
}
function mount() {
  mockInvocations();
  render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><OfficialBrokerInvitationPanel broker={{ id: 'broker-1', full_name: 'Dana' }} useDiscoveredWhatsApp onClose={() => {}} /></QueryClientProvider>);
}
it('blocks another send and keeps the panel open when a duplicate claim remains unresolved', async () => {
  mount();
  const send = await screen.findByRole('button', { name: 'שליחת הזמנה' });
  await waitFor(() => expect(send).toBeEnabled());
  const defaultInvoke = state.invoke.getMockImplementation();
  state.invoke.mockImplementation((name, options) => ['send', 'send_status'].includes(options.body.action)
    ? Promise.resolve({ data: { success: false, status: 'unresolved', reason: 'השליחה כבר החלה. בדקו היסטוריה.' }, error: null })
    : defaultInvoke?.(name, options));
  fireEvent.click(send);
  await screen.findByText('השליחה כבר החלה. בדקו היסטוריה.');
  await waitFor(() => expect(send).toBeDisabled());
  fireEvent.click(send);
  expect(state.invoke.mock.calls.filter(([, { body }]) => body.action === 'send')).toHaveLength(1);
  expect(state.invoke.mock.calls.filter(([, { body }]) => body.action === 'send_status')).toHaveLength(1);
});
it('does not restart again or show success for an unresolved resend', async () => {
  mockInvocations();
  state.restart.mockResolvedValue({ restarted: true });
  const defaultInvoke = state.invoke.getMockImplementation();
  state.invoke.mockImplementation((name, options) => ['send', 'send_status'].includes(options.body.action)
    ? Promise.resolve({ data: { success: false, status: 'unresolved', reason: 'השליחה כבר החלה. בדקו היסטוריה.' }, error: null })
    : defaultInvoke?.(name, options));
  render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><OfficialBrokerInvitationDialog broker={{ id: 'broker-1' }} restartOnOpen /></QueryClientProvider>);
  fireEvent.click(await screen.findByRole('button', { name: 'איפוס ושליחה חוזרת של הזמנה' }));
  fireEvent.click(screen.getByRole('button', { name: 'שליחת ההזמנה' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('השליחה כבר החלה');
  expect(screen.getByRole('button', { name: 'שליחת ההזמנה' })).toBeDisabled();
  expect(screen.getByRole('dialog')).toBeInTheDocument();
  expect(state.restart).toHaveBeenCalledOnce();
  expect(state.toastSuccess).not.toHaveBeenCalled();
});
it('sends only after consent and approval, binding the saved WhatsApp contact rather than a login phone', async () => {
  mount();
  const send = await screen.findByRole('button', { name: 'שליחת הזמנה' });
  await waitFor(() => expect(send).toBeEnabled());
  fireEvent.click(send);
  await waitFor(() => expect(state.invoke).toHaveBeenCalledWith('admin-broker-invitation', { body: expect.objectContaining({ action: 'send', broker_id: 'broker-1', use_discovered_whatsapp: true, consent: true, demo: false, attachment_id: null }) }));
});
it('registering new copy submits approval only and cannot send an invitation', async () => {
  state.status = 'NOT_REGISTERED'; mount();
  fireEvent.click(await screen.findByRole('button', { name: 'הגשת הנוסח לאישור Meta' }));
  await waitFor(() => expect(state.invoke).toHaveBeenCalledWith('admin-broker-invitation', { body: { action: 'register', broker_id: 'broker-1' } }));
  expect(state.invoke.mock.calls.some(([, { body }]) => body.action === 'send')).toBe(false);
});
it('keeps the broker invitation trigger unavailable without either valid recipient number', async () => {
  state.eligible = false;
  mockInvocations();
  render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><OfficialBrokerInvitationDialog broker={{ id: 'broker-2', full_name: 'Dana' }} /></QueryClientProvider>);
  await waitFor(() => expect(state.invoke).toHaveBeenCalled());
  expect(screen.queryByRole('button', { name: 'שליחת הזמנה רשמית בWhatsApp' })).toBeNull();
  expect(state.invoke.mock.calls.some(([, { body }]) => body.action === 'send')).toBe(false);
});
it('does not enable sending when both the personal WhatsApp and profile phone are missing', async () => {
  state.eligible = false;
  mount();
  const send = await screen.findByRole('button', { name: 'שליחת הזמנה' });
  await waitFor(() => expect(state.invoke.mock.calls.some(([, { body }]) => body.action === 'whatsapp_eligibility')).toBe(true));
  expect(send).toBeDisabled();
  fireEvent.click(send);
  expect(state.invoke.mock.calls.some(([, { body }]) => body.action === 'send')).toBe(false);
});
it('does not send a first invitation to an active or already invited account even with an approved template and saved WhatsApp', async () => {
  state.canSend = false;
  mount();
  const send = await screen.findByRole('button', { name: 'שליחת הזמנה' });
  await waitFor(() => expect(state.invoke.mock.calls.some(([, { body }]) => body.action === 'whatsapp_eligibility')).toBe(true));
  expect(send).toBeDisabled();
  fireEvent.click(send);
  expect(state.invoke.mock.calls.some(([, { body }]) => body.action === 'send')).toBe(false);
});
it('does not report success or retry when eligibility changes after the panel opens', async () => {
  mockInvocations();
  const onSent = vi.fn();
  render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><OfficialBrokerInvitationPanel broker={{ id: 'broker-1' }} onClose={() => {}} onSent={onSent} /></QueryClientProvider>);
  const send = await screen.findByRole('button', { name: 'שליחת הזמנה' });
  await waitFor(() => expect(send).toBeEnabled());
  const defaultInvoke = state.invoke.getMockImplementation();
  state.invoke.mockImplementation((name, options) => {
    if (options.body.action === 'send') {
      state.canSend = false;
      return Promise.resolve({ data: { status: 'skipped', success: false, reason: 'already active' }, error: null });
    }
    return defaultInvoke?.(name, options);
  });
  fireEvent.click(send);
  await waitFor(() => expect(send).toBeDisabled());
  expect(onSent).not.toHaveBeenCalled();
  expect(state.invoke.mock.calls.filter(([, { body }]) => body.action === 'send')).toHaveLength(1);
});
it('restarts and immediately sends the first consent template, closing only after Meta accepts it', async () => {
  state.canSend = false;
  mockInvocations();
  state.restart.mockImplementation(async () => { state.canSend = true; return { restarted: true }; });
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  // Regression: background cache refreshes used to hold the mutation pending forever.
  vi.spyOn(qc, 'invalidateQueries').mockImplementation(() => new Promise(() => {}));
  render(<QueryClientProvider client={qc}><OfficialBrokerInvitationDialog broker={{ id: 'broker-1', full_name: 'Dana' }} restartOnOpen /></QueryClientProvider>);
  const trigger = await screen.findByRole('button', { name: 'איפוס ושליחה חוזרת של הזמנה' });
  await waitFor(() => expect(trigger).toBeEnabled());
  fireEvent.click(trigger);
  expect(state.restart).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: 'שליחת ההזמנה' }));
  await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  expect(state.restart).toHaveBeenCalledOnce();
  expect(state.restart).toHaveBeenCalledWith({ data: { brokerId: 'broker-1', requestId: expect.any(String), confirmed: true } });
  const send = state.invoke.mock.calls.find(([, { body }]) => body.action === 'send');
  expect(send?.[1].body).toEqual(expect.objectContaining({ action: 'send', broker_id: 'broker-1', request_id: expect.any(String), consent: true, demo: false, attachment_id: null, use_discovered_whatsapp: true }));
  expect(send?.[1].body.request_id).not.toBe(state.restart.mock.calls[0]?.[0].data.requestId);
  expect(state.toastSuccess).toHaveBeenCalledWith('Meta קיבלה את ההזמנה לשליחה בWhatsApp. מסירה לנמען טרם אומתה.');
});
it('does not reset or send when the resend dialog is closed', async () => {
  mockInvocations();
  render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><OfficialBrokerInvitationDialog broker={{ id: 'broker-1' }} restartOnOpen /></QueryClientProvider>);
  fireEvent.click(await screen.findByRole('button', { name: 'איפוס ושליחה חוזרת של הזמנה' }));
  fireEvent.click(screen.getByRole('button', { name: 'סגירה' }));
  expect(state.restart).not.toHaveBeenCalled();
  expect(state.invoke.mock.calls.some(([, { body }]) => body.action === 'send')).toBe(false);
});
it('clears loading and reports a Hebrew error when the protected restart fails', async () => {
  mockInvocations();
  state.restart.mockRejectedValue(new Error('לא ניתן לאפס את ההזמנה כרגע. נסו שוב.'));
  render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><OfficialBrokerInvitationDialog broker={{ id: 'broker-1' }} restartOnOpen /></QueryClientProvider>);
  fireEvent.click(await screen.findByRole('button', { name: 'איפוס ושליחה חוזרת של הזמנה' }));
  fireEvent.click(screen.getByRole('button', { name: 'שליחת ההזמנה' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('לא ניתן לאפס את ההזמנה כרגע. נסו שוב.');
  expect(screen.getByRole('button', { name: 'שליחת ההזמנה' })).toBeEnabled();
  expect(screen.queryByRole('button', { name: 'שולח…' })).toBeNull();
  expect(screen.getByRole('dialog')).toBeInTheDocument();
  expect(state.toastError).toHaveBeenCalledWith('לא ניתן לאפס את ההזמנה כרגע. נסו שוב.');
  expect(state.invoke.mock.calls.some(([, { body }]) => body.action === 'send')).toBe(false);
});
it('keeps the dialog open, clears loading and never retries automatically when sending fails after restart', async () => {
  mockInvocations();
  state.restart.mockResolvedValue({ restarted: true });
  const defaultInvoke = state.invoke.getMockImplementation();
  state.invoke.mockImplementation((name, options) => options.body.action === 'send'
    ? Promise.resolve({ data: null, error: { message: 'שליחת ההזמנה נכשלה' } })
    : defaultInvoke?.(name, options));
  render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><OfficialBrokerInvitationDialog broker={{ id: 'broker-1' }} restartOnOpen /></QueryClientProvider>);
  fireEvent.click(await screen.findByRole('button', { name: 'איפוס ושליחה חוזרת של הזמנה' }));
  fireEvent.click(screen.getByRole('button', { name: 'שליחת ההזמנה' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('שליחת ההזמנה נכשלה');
  expect(screen.getByRole('button', { name: 'שליחת ההזמנה' })).toBeEnabled();
  expect(screen.getByRole('dialog')).toBeInTheDocument();
  expect(state.toastSuccess).not.toHaveBeenCalled();
  expect(state.toastError).toHaveBeenCalledWith('שליחת ההזמנה נכשלה');
  expect(state.invoke.mock.calls.filter(([, { body }]) => body.action === 'send')).toHaveLength(1);
});
it('stays open and busy until the send resolves and ignores duplicate confirmation clicks', async () => {
  mockInvocations();
  state.restart.mockResolvedValue({ restarted: true });
  let resolveSend: ((value: { data: { success: boolean; status: string; message_id: string } }) => void) | undefined;
  const defaultInvoke = state.invoke.getMockImplementation();
  state.invoke.mockImplementation((name, options) => {
    if (options.body.action === 'send') return new Promise(resolve => { resolveSend = resolve; });
    return defaultInvoke?.(name, options);
  });
  render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><OfficialBrokerInvitationDialog broker={{ id: 'broker-1' }} restartOnOpen /></QueryClientProvider>);
  fireEvent.click(await screen.findByRole('button', { name: 'איפוס ושליחה חוזרת של הזמנה' }));
  const confirm = screen.getByRole('button', { name: 'שליחת ההזמנה' });
  fireEvent.click(confirm);
  const pending = await screen.findByRole('button', { name: 'שולח…' });
  expect(pending).toBeDisabled();
  fireEvent.click(pending);
  expect(screen.getByRole('dialog')).toBeInTheDocument();
  expect(state.toastSuccess).not.toHaveBeenCalled();
  expect(state.invoke.mock.calls.filter(([, { body }]) => body.action === 'send')).toHaveLength(1);
  resolveSend?.({ data: { success: true, status: 'accepted', message_id: 'wamid.delayed' } });
  await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  expect(state.toastSuccess).toHaveBeenCalledOnce();
});