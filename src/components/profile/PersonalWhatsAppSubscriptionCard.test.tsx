import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { PersonalWhatsAppSubscriptionCard } from './PersonalWhatsAppSubscriptionCard';
vi.mock('@/hooks/usePersonalWaTrialDays', () => ({ usePersonalWaTrialDays: () => ({ data: 7 }) }));

const mocks = vi.hoisted(() => ({
  setup: vi.fn(),
  poll: vi.fn(),
}));

vi.mock('@tanstack/react-start', () => ({ useServerFn: (fn: unknown) => fn }));
vi.mock('@/hooks/useAuth', () => ({ useAuth: () => ({ user: { id: 'workspace-a' } }) }));
vi.mock('@/integrations/supabase/client', () => ({ supabase: {} }));
vi.mock('@/lib/personalWhatsAppSetup.functions', () => ({
  getPersonalWaSetup: mocks.setup,
  pollPersonalWaLink: mocks.poll,
  beginPersonalWaLink: vi.fn(),
  disconnectPersonalWa: vi.fn(),
  recordPersonalWaOtpSent: vi.fn(),
  resetPersonalWaLinkFn: vi.fn(),
  restartPersonalWaPairingFn: vi.fn(),
  diagnosePersonalWaFn: vi.fn(),
}));
vi.mock('@/hooks/useSuperAdminGate', () => ({ useSuperAdminGate: () => ({ enabled: false }) }));
vi.mock('./PersonalWhatsAppIdentityCard', () => ({ PersonalWhatsAppIdentityCard: () => null }));
vi.mock('./WhatsAppLinkSlider', () => ({ WhatsAppLinkSlider: () => <div>הוראות קישור</div> }));

beforeEach(() => {
  vi.useFakeTimers();
  const issuedAt = new Date().toISOString();
  mocks.setup.mockResolvedValue({
    stage: 'link', paid: false, provisioningReady: true, phone: '0546811841', connectionPending: true, trial: null,
    progress: { phone: '0546811841', otpSentAt: issuedAt, otpChannel: 'sms', verified: true, pairingCode: 'ABCD1234', codeIssuedAt: issuedAt, phaseStartedAt: issuedAt },
  });
  mocks.poll.mockRejectedValue(new Error('בדיקת מצב המופע נכשל: שרת Green API לא זמין (קוד 502)'));
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  vi.useRealTimers();
});

function renderCard() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={client}><PersonalWhatsAppSubscriptionCard showIdentity={false} /></QueryClientProvider>);
}

it('keeps completed steps, the code and benefits stable through 502 retries and offers one immediate recheck', async () => {
  renderCard();
  await act(async () => { await vi.advanceTimersByTimeAsync(0); });
  expect(screen.getByText('ABCD1234')).toBeInTheDocument();

  for (let attempt = 0; attempt < 3; attempt += 1) {
    await act(async () => { await vi.advanceTimersByTimeAsync(10000); });
  }

  const alert = screen.getByRole('alert');
  expect(document.body.textContent).not.toMatch(/Green/i);
  expect(within(alert).getAllByRole('button')).toHaveLength(1);
  expect(screen.getByText('ABCD1234')).toBeInTheDocument();
  const steps = within(screen.getByRole('list', { name: 'שלבי החיבור' })).getAllByRole('listitem');
  expect(steps[0]).toHaveTextContent('✓');
  expect(steps[1]).toHaveTextContent('✓');
  expect(steps[2]).toHaveAttribute('aria-current', 'step');
  expect(screen.getByText('עבודה ישירה מהמספר האישי והמוכר שלך מול לקוחות')).toBeInTheDocument();
  expect(screen.getByText('בתום 7 ימי הניסיון התעריף הוא 59 ש"ח לחודש')).toBeInTheDocument();

  fireEvent.click(screen.getByRole('button', { name: 'בדיקה חוזרת' }));
  expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  await act(async () => { await vi.advanceTimersByTimeAsync(10000); });
  expect(mocks.poll).toHaveBeenCalledTimes(4);
  expect(screen.getByText('ABCD1234')).toBeInTheDocument();
  expect(screen.queryByRole('alert')).not.toBeInTheDocument();
});
