import { act, cleanup, render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, expect, it, vi } from 'vitest';
import { BrokerScannerPanel } from './BrokerScannerPanel';

vi.mock('@/hooks/useSuperAdminGate', () => ({ useSuperAdminGate: () => ({ enabled: true, uid: 'admin' }) }));
vi.mock('@/hooks/useAuth', () => ({ useAuth: () => ({ user: { id: 'admin' } }) }));
vi.mock('@/hooks/useAdminImportJobs', () => ({ useAdminImportJobs: () => ({ data: [] }) }));
vi.mock('@/lib/router-compat', () => ({ useNavigate: () => vi.fn() }));
vi.mock('@/lib/brokerWhatsAppRequest', () => ({ brokerWhatsAppRequest: () => new Promise(() => {}), withBrokerStatusSlot: (call: () => unknown) => call() }));
vi.mock('@/integrations/supabase/client', () => ({ supabase: { rpc: async () => ({ data: [], error: null }) } }));
vi.mock('./BulkBrokerWhatsAppScan', () => ({ BulkBrokerWhatsAppScan: () => null }));
vi.mock('./BulkBrokerRegistryRecheck', () => ({ BulkBrokerRegistryRecheck: () => null }));
vi.mock('./BrokerInviteBatchMenu', () => ({ BrokerInviteBatchMenu: () => null }));
vi.mock('./BrokerGenderSort', () => ({ BrokerGenderSort: () => null }));
vi.mock('./ManualPendingOffice', () => ({ ManualPendingOffice: () => null }));
vi.mock('./BrokerWaAudit', () => ({ BrokerWaAudit: () => null, BrokerWaAuditWatcher: () => null }));

const clients: QueryClient[] = [];
afterEach(() => { cleanup(); clients.forEach(client => client.clear()); clients.length = 0; sessionStorage.clear(); });
const key = ['broker-wa-scanner', 'admin'];
const activeLine = { settings: { enabled: true, paused: false, daily_cap: 15, connected: true, webhook_ready: true }, credentials_ready: true, used_today: 3 };
function mount() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity } } });
  clients.push(client);
  client.setQueryData(['broker-contact-queue', 'admin'], { brokers: [] });
  client.setQueryData(['broker-whatsapp-batch', 'admin'], { batch: null });
  render(<QueryClientProvider client={client}><BrokerScannerPanel /></QueryClientProvider>);
  return client;
}

it('keeps hooks stable when the initial loading state becomes ready', async () => {
  const client = mount();
  expect(screen.getByLabelText('טוען קו סריקה')).toBeInTheDocument();
  await act(async () => { client.setQueryData(key, activeLine); });
  expect(await screen.findByRole('region', { name: 'קו סריקת WhatsApp ייעודי' })).toBeInTheDocument();
});

it('keeps hooks stable when an unavailable status recovers', async () => {
  const client = mount();
  await act(async () => { client.getQueryCache().find({ queryKey: key })?.setState({ status: 'error', error: new Error('unavailable'), fetchStatus: 'idle' }); });
  expect(await screen.findByRole('button', { name: 'רענון מצב קו הסריקה' })).toBeInTheDocument();
  await act(async () => { client.setQueryData(key, activeLine); });
  expect(await screen.findByRole('region', { name: 'קו סריקת WhatsApp ייעודי' })).toBeInTheDocument();
});