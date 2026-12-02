import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, expect, it, vi } from 'vitest';
import { OfficialBrokerInvitationDialog, OfficialBrokerInvitationPanel } from './OfficialBrokerInvitationDialog';
const state = vi.hoisted(() => ({ invoke: vi.fn(), restart: vi.fn(), status: 'APPROVED', eligible: true, canSend: true }));
vi.mock('@tanstack/react-start', () => ({ useServerFn: (fn: unknown) => fn }));
vi.mock('@/lib/brokerInvitationRestart.functions', () => ({ restartBrokerInvitation: state.restart }));
vi.mock('@/hooks/useSuperAdminGate', () => ({ useSuperAdminGate: () => ({ enabled: true, uid: 'admin' }) }));
vi.mock('@/integrations/supabase/client', () => ({ supabase: { functions: { invoke: state.invoke }, rpc: async () => ({ data: { stage: 'not_invited', pending_properties: 2 }, error: null }) } }));
vi.mock('@/lib/officialWa', () => ({ getOfficialWaNumber: async () => '972537983832', OFFICIAL_WABA_PHONE: '972537983832' }));
vi.mock('@/hooks/useCampaignPricing', () => ({ useCampaignPricing: () => ({ data: [{ action_key: 'whatsapp_marketing', price_agorot: 100 }] }) }));
afterEach(() => { cleanup(); state.invoke.mockReset(); state.restart.mockReset(); state.status = 'APPROVED'; state.eligible = true; state.canSend = true; });
function mockInvocations() {
  state.invoke.mockImplementation((_name, { body }) => {
    if (body.action === 'whatsapp_eligibility') return Promise.resolve({ data: { eligible: state.eligible, can_send: state.canSend, reason: state.canSend ? '' : 'already active' }, error: null });
    if (body.action === 'register') state.status = 'PENDING';
    return Promise.resolve({ data: { status: state.status, can_send: state.canSend, demo_link: 'https://toraff.co.il/demo/broker' }, error: null });
  });
}
function mount() {
  mockInvocations();
  render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><OfficialBrokerInvitationPanel broker={{ id: 'broker-1', full_name: 'Dana' }} useDiscoveredWhatsApp onClose={() => {}} /></QueryClientProvider>);
}
it('sends only after consent and approval, binding the saved WhatsApp contact rather than a login phone', async () => {
  mount();
  const send = await screen.findByRole('button', { name: 'שליחת הזמנה' });
  await waitFor(() => expect(send).toBeEnabled());
  fireEvent.click(send);
  await waitFor(() => expect(state.invoke).toHaveBeenCalledWith('admin-broker-invitation', { body: expect.objectContaining({ action: 'send', broker_id: 'broker-1', use_discovered_whatsapp: true, consent: true, demo: false }) }));
});
it('registering new copy submits approval only and cannot send an invitation', async () => {
  state.status = 'NOT_REGISTERED'; mount();
  fireEvent.click(await screen.findByRole('button', { name: 'הגשת הנוסח לאישור Meta' }));
  await waitFor(() => expect(state.invoke).toHaveBeenCalledWith('admin-broker-invitation', { body: { action: 'register', broker_id: 'broker-1' } }));
  expect(state.invoke.mock.calls.some(([, { body }]) => body.action === 'send')).toBe(false);
});
it('keeps the broker invitation trigger unavailable without a saved personal WhatsApp', async () => {
  state.eligible = false;
  mockInvocations();
  render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><OfficialBrokerInvitationDialog broker={{ id: 'broker-2', full_name: 'Dana' }} /></QueryClientProvider>);
  await waitFor(() => expect(state.invoke).toHaveBeenCalled());
  expect(screen.queryByRole('button', { name: 'שליחת הזמנה רשמית ב־WhatsApp' })).toBeNull();
  expect(state.invoke.mock.calls.some(([, { body }]) => body.action === 'send')).toBe(false);
});
it('does not enable sending after consent when the saved WhatsApp is missing', async () => {
  state.eligible = false;
  mount();
  const send = await screen.findByRole('button', { name: 'שליחת הזמנה' });
  await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('לא נעשה שימוש בטלפון איש הקשר או בטלפון הכניסה'));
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
it('restarts an active broker only after confirmation and still requires a separate send', async () => {
  state.canSend = false;
  mockInvocations();
  state.restart.mockImplementation(async () => { state.canSend = true; return { restarted: true }; });
  render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><OfficialBrokerInvitationDialog broker={{ id: 'broker-1', full_name: 'Dana' }} restartOnOpen /></QueryClientProvider>);
  const trigger = await screen.findByRole('button', { name: 'איפוס ושליחה חוזרת של הזמנה' });
  await waitFor(() => expect(trigger).toBeEnabled());
  fireEvent.click(trigger);
  expect(state.restart).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: 'איפוס והמשך להזמנה' }));
  const send = await screen.findByRole('button', { name: 'שליחת הזמנה' });
  await waitFor(() => expect(send).toBeEnabled());
  expect(state.restart).toHaveBeenCalledOnce();
  expect(state.restart).toHaveBeenCalledWith({ data: { brokerId: 'broker-1', requestId: expect.any(String), confirmed: true } });
  expect(state.invoke.mock.calls.some(([, { body }]) => body.action === 'send')).toBe(false);
});
it('does not reset or send when the resend confirmation is cancelled', async () => {
  mockInvocations();
  render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><OfficialBrokerInvitationDialog broker={{ id: 'broker-1' }} restartOnOpen /></QueryClientProvider>);
  fireEvent.click(await screen.findByRole('button', { name: 'איפוס ושליחה חוזרת של הזמנה' }));
  fireEvent.click(screen.getByRole('button', { name: 'ביטול' }));
  expect(state.restart).not.toHaveBeenCalled();
  expect(state.invoke.mock.calls.some(([, { body }]) => body.action === 'send')).toBe(false);
});
it('never exposes sending when the protected restart fails', async () => {
  mockInvocations();state.restart.mockRejectedValue(new Error('blocked'));
  render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><OfficialBrokerInvitationDialog broker={{ id: 'broker-1' }} restartOnOpen /></QueryClientProvider>);
  fireEvent.click(await screen.findByRole('button', { name: 'איפוס ושליחה חוזרת של הזמנה' }));
  fireEvent.click(screen.getByRole('button', { name: 'איפוס והמשך להזמנה' }));
  await screen.findByRole('alert');
  expect(screen.queryByRole('button', { name: 'שליחת הזמנה' })).toBeNull();
  expect(state.invoke.mock.calls.some(([, { body }]) => body.action === 'send')).toBe(false);
});