import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AiResponseToggle } from './AiResponseToggle';

const mocks = vi.hoisted(() => ({
  update: vi.fn(),
  settings: {
    enable_ai_autopilot: true,
    enable_voice_calls: true,
    enable_auto_followups: true,
    enable_community_broadcasts: true,
    enable_client_portal: true,
    enable_broker_referrals: true,
    enable_featured_listings: true,
    enable_pending_extraction: true,
    ai_paused: false,
    ai_paused_reason: null,
    ai_paused_at: null,
    extra: {},
  },
}));

vi.mock('@/hooks/usePlatformSettings', () => ({
  usePlatformSettings: () => ({ settings: mocks.settings, update: mocks.update, isUpdating: false }),
}));
vi.mock('@/hooks/useWorkspace', () => ({ useActiveWorkspaceOwnerId: () => 'workspace' }));
vi.mock('@/hooks/useCampaignPricing', () => ({ useCampaignPricing: () => ({ data: [
  { action_key: 'ai_call_minute', price_agorot: 80, unit_he: 'דקה', label_he: 'שיחה' },
  { action_key: 'ivr_minute', price_agorot: 20, unit_he: 'דקה', label_he: 'הקלטה' },
], isPending: false, isError: false, refetch: vi.fn() }) }));
vi.mock('@/components/RitaAvatar', () => ({
  RitaAvatar: ({ className }: { className?: string }) => <span data-testid="rita-avatar" className={className} />,
}));

vi.mock('@/components/profile/PersonalWhatsAppSubscriptionCard', () => ({ usePersonalWhatsAppSetup: () => ({ data: undefined }) }));

describe('Rita automation settings', () => {
  beforeEach(() => {
    mocks.update.mockReset();
    mocks.update.mockResolvedValue(undefined);
    mocks.settings.enable_ai_autopilot = true;
    mocks.settings.enable_voice_calls = true;
    (mocks.settings as Record<string, unknown>).rita_mode = 'autopilot';
  });

  it('opens the full-screen screening guide and returns to the settings dialog', async () => {
    render(<AiResponseToggle module="chats" />);
    fireEvent.click(screen.getByRole('button', { name: 'הגדרות ריטה' }));
    fireEvent.click(await screen.findByRole('button', { name: 'הסבר על שאלות סינון' }));
    const guide = await screen.findByRole('dialog', { name: 'איך שאלות סינון עוזרות לריטה?' });
    expect(guide).toHaveAttribute('data-fullscreen');
    fireEvent.click(screen.getByRole('button', { name: 'הבנתי, חזרה להגדרות' }));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'איך שאלות סינון עוזרות לריטה?' })).not.toBeInTheDocument());
    expect(screen.getByRole('radiogroup', { name: 'מצב ריטה בכל הפניות' })).toBeVisible();
  });

  it('shows the buyer scope and saves only buyer settings', async () => {
    render(<AiResponseToggle module="leads" clientKind="buyer" scopeLabel="קונים" />);
    fireEvent.click(screen.getByRole('button', { name: 'הגדרות ריטה' }));
    expect(await screen.findByText('ההגדרה חלה על כל הפעילות מול רשימת קונים')).toBeVisible();
    fireEvent.click(screen.getByRole('radio', { name: /^חצי אוטומט/ }));
    fireEvent.click(screen.getByRole('button', { name: 'אישור השינוי (1)' }));
    await waitFor(() => expect(mocks.update).toHaveBeenCalled());
    expect(mocks.update).toHaveBeenCalledWith({ extra: { rita_client_kind_modes: { buyer: 'semi' } } });
    expect(mocks.update).not.toHaveBeenCalledWith(expect.objectContaining({ rita_mode: expect.anything() }));
  });

  it('updates only the handling mode when the broker selects semi automatic', async () => {
    render(<AiResponseToggle module="leads" />);
    fireEvent.click(screen.getByRole('button', { name: 'הגדרות ריטה' }));
    fireEvent.click(await screen.findByRole('radio', { name: /^חצי אוטומט/ }));
    fireEvent.click(screen.getByRole('button', { name: 'אישור השינוי (1)' }));
    await waitFor(() => expect(mocks.update).toHaveBeenCalled());
    expect(mocks.update).toHaveBeenCalledWith({ rita_mode: 'semi', enable_ai_autopilot: false });
    expect(mocks.update).not.toHaveBeenCalledWith(expect.objectContaining({ enable_voice_calls: expect.anything() }));
  });

  it('shows the trigger as a square in the automation frame: 2px white gap and a 2px border in the mode color', () => {
    (mocks.settings as Record<string, unknown>).rita_mode = 'semi';
    render(<AiResponseToggle module="chats" />);
    const frame = screen.getByRole('button', { name: 'הגדרות ריטה' }).querySelector('[data-automation-avatar]') as HTMLElement;
    expect(frame).toHaveAttribute('data-automation-avatar', 'semi');
    expect(frame).toHaveClass('rounded-md', 'border-2', 'bg-white', 'p-[2px]');
    expect(frame).not.toHaveClass('rounded-full');
    expect(frame.style.borderColor).toBe('#f97316');
  });
});
