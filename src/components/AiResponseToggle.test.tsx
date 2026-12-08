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

describe('Rita automation settings', () => {
  beforeEach(() => {
    mocks.update.mockReset();
    mocks.update.mockResolvedValue(undefined);
    mocks.settings.enable_ai_autopilot = true;
    mocks.settings.enable_voice_calls = true;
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

  it('keeps handling and automatic-call setting updates independent', async () => {
    render(<AiResponseToggle module="leads" />);
    fireEvent.click(screen.getByRole('button', { name: 'הגדרות ריטה' }));
    fireEvent.click(await screen.findByRole('switch', { name: 'שיחות אוטומטיות עם ריטה' }));
    expect(mocks.update).toHaveBeenCalledWith({ enable_voice_calls: false });
    fireEvent.click(screen.getByRole('radio', { name: 'חצי אוטומט' }));
    expect(mocks.update).toHaveBeenCalledWith({ rita_mode: 'semi', enable_ai_autopilot: false });
  });

  it('opens and closes voice help without enabling calls or changing settings', async () => {
    render(<AiResponseToggle module="chats" />);
    fireEvent.click(screen.getByRole('button', { name: 'הגדרות ריטה' }));
    fireEvent.click(await screen.findByRole('button', { name: 'הסבר על מענה קולי אוטומטי' }));
    await screen.findByRole('dialog', { name: 'איך עובד המענה הקולי של ריטה?' });
    fireEvent.click(screen.getByRole('button', { name: 'הבנתי, חזרה להגדרות' }));
    await waitFor(() => expect(screen.getByRole('switch', { name: 'שיחות אוטומטיות עם ריטה' })).toBeVisible());
    expect(mocks.update).not.toHaveBeenCalled();
  });
});
