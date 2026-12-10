import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, expect, it, vi } from 'vitest';
import { CampaignChannelPicker, DISTRIBUTION_CHANNELS } from './CampaignChannelPicker';
import { INVENTORY_TOOL_EVENT } from '@/lib/inventoryCollection';

const mocks = vi.hoisted(() => ({ state: vi.fn(), pricing: [] as { action_key: string; label_he: string; unit_he: string; price_agorot: number }[] }));

vi.mock('@tanstack/react-router', () => ({ Link: ({ to, children, ...props }: { to: string; children: React.ReactNode }) => <a href={to} {...props}>{children}</a> }));

vi.mock('@/lib/router-compat', () => ({ useNavigate: () => vi.fn() }));
vi.mock('@/hooks/useCampaignPricing', () => ({ useCampaignPricing: () => ({ data: mocks.pricing, isLoading: false, isError: false }) }));
vi.mock('@/hooks/usePersonalWaTrialDays', () => ({ usePersonalWaTrialDays: () => ({ data: 7 }) }));
vi.mock('@/components/profile/PersonalWhatsAppSubscriptionCard', () => ({ usePersonalWhatsAppSetup: () => ({ data: { trial: null } }) }));
vi.mock('./CampaignServiceIcon', () => ({ CampaignServiceIcon: () => null }));
vi.mock('@/hooks/useMetaPageBinding', () => ({ useMetaPageBinding: () => ({ data: null }), useRefreshMetaPageBinding: () => () => {} }));
vi.mock('@/hooks/useFacebookHealth', () => ({ useRefreshFacebookHealth: () => () => {} }));
vi.mock('@/hooks/useWorkspace', () => ({ useActiveWorkspaceOwnerId: () => 'workspace-a' }));
vi.mock('@/lib/cloudSession', () => ({ getCloudSessionState: mocks.state }));
vi.mock('@/integrations/supabase/client', () => ({ supabase: { functions: { invoke: vi.fn() } } }));
vi.mock('@/lib/facebookPageConnect', () => ({ callMetaPageConnect: vi.fn(async () => ({ bindings: [] })) }));
vi.mock('@/lib/facebookConnectionFlow', () => ({ openFacebookConnection: vi.fn() }));
vi.mock('@/lib/campaignFeedCache', () => ({ purgeCachedPostsForPage: vi.fn() }));

const ACTIVE = { active: true, status: 'active', expiresAt: null, workerReady: true, lastError: null };
const INACTIVE = { active: false, status: null, expiresAt: null, workerReady: true, lastError: null };

function mount(selected: 'facebook' | 'sms' | null) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <CampaignChannelPicker selected={selected} onSelect={() => {}} onBack={() => {}} />
    </QueryClientProvider>,
  );
}

afterEach(() => { cleanup(); mocks.state.mockReset(); mocks.pricing = []; });

it('shows the free trial tag while the personal WhatsApp tab is open', () => {
  mocks.pricing = [{ action_key: 'whatsapp_marketing', label_he: 'הודעת וואטסאפ שיווקית', unit_he: 'הודעה', price_agorot: 25 }];
  const { container } = render(<CampaignChannelPicker selected="whatsapp" onSelect={() => {}} onBack={() => {}} whatsappSource="personal" />);
  expect(container.textContent).toContain('7 ימי ניסיון חינם');
  expect(container.textContent).not.toContain('קרדיט');
});

it('shows the price-list message price while the official WhatsApp tab is open', () => {
  mocks.pricing = [{ action_key: 'whatsapp_marketing', label_he: 'הודעת וואטסאפ שיווקית', unit_he: 'הודעה', price_agorot: 25 }];
  const { container } = render(<CampaignChannelPicker selected="whatsapp" onSelect={() => {}} onBack={() => {}} whatsappSource="official" />);
  expect(container.textContent).toContain('1 קרדיט להודעה');
  expect(container.textContent).not.toContain('59 ש"ח');
});

it.each(DISTRIBUTION_CHANNELS)('selects only the requested $id channel', ({ id, label }) => {
  mocks.state.mockResolvedValue(ACTIVE);
  const onSelect = vi.fn();
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <CampaignChannelPicker selected={null} onSelect={onSelect} onBack={() => {}} />
    </QueryClientProvider>,
  );
  fireEvent.click(screen.getByRole('button', { name: `בחירת ${label}` }));
  expect(onSelect).toHaveBeenCalledExactlyOnceWith(id);
});

it.each(['Facebook', 'Instagram'])('opens the available %s channel without a preparation warning', label => {
  const listener = vi.fn();
  window.addEventListener(INVENTORY_TOOL_EVENT, listener);
  const onSelect = vi.fn();
  render(<CampaignChannelPicker selected={null} onSelect={onSelect} onBack={() => {}} />);
  fireEvent.click(screen.getByRole('button', { name: `בחירת ${label}` }));
  expect(listener).not.toHaveBeenCalled();
  expect(onSelect).toHaveBeenCalledExactlyOnceWith(label.toLowerCase());
  window.removeEventListener(INVENTORY_TOOL_EVENT, listener);
});

it('does not select a sending channel when opening monitoring', () => {
  const onSelect = vi.fn();
  render(<CampaignChannelPicker selected={null} onSelect={onSelect} onBack={() => {}} />);
  const link = screen.getByRole('link', { name: 'ניטור והתערבות' });
  link.addEventListener('click', event => event.preventDefault());
  fireEvent.click(link);
  expect(onSelect).not.toHaveBeenCalled();
});

it('returns to channel selection without selecting a different channel', () => {
  mocks.state.mockResolvedValue(ACTIVE);
  const onBack = vi.fn();
  const onSelect = vi.fn();
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <CampaignChannelPicker selected="sms" onSelect={onSelect} onBack={onBack} />
    </QueryClientProvider>,
  );
  fireEvent.click(screen.getByRole('button', { name: 'חזרה לבחירת ערוץ' }));
  expect(onBack).toHaveBeenCalledTimes(1);
  expect(onSelect).not.toHaveBeenCalled();
});

it('hides the Facebook page chooser while the cloud session is not connected', async () => {
  mocks.state.mockResolvedValue(INACTIVE);
  mount('facebook');
  await waitFor(() => expect(mocks.state).toHaveBeenCalled());
  expect(screen.queryByRole('button', { name: 'בחירת עמוד פייסבוק' })).not.toBeInTheDocument();
});

it('shows the Facebook page chooser once the cloud session is connected', async () => {
  mocks.state.mockResolvedValue(ACTIVE);
  mount('facebook');
  await waitFor(() => expect(screen.getByRole('button', { name: 'בחירת עמוד פייסבוק' })).toBeInTheDocument());
});
