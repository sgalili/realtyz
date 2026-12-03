import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, expect, it, vi } from 'vitest';
const state = vi.hoisted(() => ({ send: vi.fn(), enabled: true }));
vi.mock('@tanstack/react-start', () => ({ useServerFn: (fn: unknown) => fn }));
vi.mock('@/lib/adminEmailReinvitation.functions', () => ({ reinviteAccountByEmail: state.send }));
vi.mock('@/hooks/useSuperAdminGate', () => ({ useSuperAdminGate: () => ({ enabled: state.enabled, uid: 'admin' }) }));
vi.mock('./OfficialBrokerInvitationDialog', () => ({ OfficialBrokerInvitationDialog: () => null }));
import { AccountReinvitationActions } from './AccountReinvitationActions';
afterEach(() => { cleanup(); state.send.mockReset(); state.enabled = true; });
const account = { id: 'e49ac14c-0def-4518-b4f9-c7aa493a960d', full_name: 'בן לגזיאל', email: 'ben@example.com' };
function setup() { return render(<QueryClientProvider client={new QueryClient()}><AccountReinvitationActions account={account} /></QueryClientProvider>); }
it('sends the exact existing account once despite duplicate clicks and closes after provider acceptance', async () => {
  let resolve: ((value: unknown) => void) | undefined;
  state.send.mockReturnValue(new Promise(r => { resolve = r; }));
  setup();
  fireEvent.click(screen.getByRole('button', { name: 'הזמנה מחדש באימייל' }));
  const submit = screen.getByRole('button', { name: 'איפוס ושליחה באימייל' });
  fireEvent.click(submit); fireEvent.click(submit);
  expect(state.send).toHaveBeenCalledTimes(1);
  expect(state.send.mock.calls[0]?.[0]).toEqual({ data: { brokerId: account.id, requestId: expect.any(String), confirmed: true } });
  resolve?.({ accepted: true, messageId: 'provider-id' });
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
});
it('leaves failed invitations open and clears the busy state for review', async () => {
  state.send.mockRejectedValue(new Error('send needs review'));
  setup(); fireEvent.click(screen.getByRole('button', { name: 'הזמנה מחדש באימייל' }));
  fireEvent.click(screen.getByRole('button', { name: 'איפוס ושליחה באימייל' }));
  await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('send needs review'));
  expect(screen.getByRole('button', { name: 'איפוס ושליחה באימייל' })).toBeEnabled();
});
it('does not expose re-invitation actions to a non-Super Admin', () => {
  state.enabled = false; setup();
  expect(screen.queryByRole('button')).toBeNull();
});