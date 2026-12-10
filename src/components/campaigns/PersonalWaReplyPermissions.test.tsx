import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { PersonalWaReplyPermissions } from './PersonalWaReplyPermissions';
import { defaultPersonalWaReplySettings } from '@/lib/personalWaReplyPolicy';
const mocks = vi.hoisted(() => ({ read: vi.fn(), save: vi.fn() }));
vi.mock('@tanstack/react-start', () => ({ useServerFn: (fn: unknown) => fn }));
vi.mock('@/lib/personalWaReplyPermissions.functions', () => ({ readPersonalWaReplyPermissions: mocks.read, savePersonalWaReplyPermissions: mocks.save }));
afterEach(() => { cleanup(); vi.clearAllMocks(); });
it('keeps saved identity and mode unchanged when their title defaults are displayed', async () => {
  const initial = { ...defaultPersonalWaReplySettings, identity: 'self' as const, mode: 'notify' as const };
  mocks.read.mockResolvedValue(initial); mocks.save.mockResolvedValue(initial);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(<QueryClientProvider client={client}><PersonalWaReplyPermissions embedded workspace="owner" user="owner" instance="instance" onClose={() => {}} /></QueryClientProvider>);
  fireEvent.click(await screen.findByRole('button', { name: 'שמירה' }));
  await waitFor(() => expect(mocks.save).toHaveBeenCalledWith({ data: { workspace: 'owner', instance: 'instance', settings: initial, confirmed: false } }));
});
