import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AffiliateInviteCard } from './AffiliateInviteCard';
vi.mock('@/hooks/useInviteBonusSettings', () => ({ INVITE_BONUS_DEFAULTS: { referrer_credits: 50, friend_credits: 25 }, useInviteBonusSettings: () => ({ data: undefined }) }));
vi.mock('@/hooks/useBonusCredits', () => ({ BONUS_CREDITS_DEFAULT: { daily: 5, welcome: 25 }, useBonusCredits: () => ({ data: undefined }) }));

const personalGender = { value: null as 'male' | 'female' | null };
vi.mock('@/i18n/personalLanguage', async () => {
  const actual = await vi.importActual<typeof import('@/i18n/personalLanguage')>('@/i18n/personalLanguage');
  return { ...actual, usePersonalLanguage: () => ({ gender: personalGender.value, command: (t?: string) => t }) };
});

vi.mock('@/hooks/useReferralProgram', () => ({ useReferralProgram: () => ({ data: { code: 'INVITE7', total: 0, earned_ils: 0, verified_deals: 0 }, isLoading: false, isError: false }) }));
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

describe('dual-win invitations', () => {
  beforeEach(() => vi.restoreAllMocks());
  it('shows 50 for the inviter and 25 plus the welcome gift for the friend, paid after license and OTP', () => {
    render(<AffiliateInviteCard />);
    expect(screen.getAllByText('50')).toHaveLength(1);
    expect(screen.getByText('25')).toBeInTheDocument();
    expect(screen.getAllByText('קרדיטים לארנק')).toHaveLength(2);
    expect(screen.getByText('הקרדיטים נכנסים לארנק אחרי שמספר רישיון התיווך של החבר אומת והוא נכנס למערכת עם קוד אימות.')).toBeInTheDocument();
    expect(screen.queryByText(/50%|Pro|₪15/)).not.toBeInTheDocument();
  });
  it('shows the masculine inviter label by default with no link field', () => {
    render(<AffiliateInviteCard />);
    expect(screen.getByText('לך · המזמין')).toBeInTheDocument();
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
  });
  it('shows the feminine inviter label for a female user', () => {
    personalGender.value = 'female';
    render(<AffiliateInviteCard />);
    expect(screen.getByText('לך · המזמינה')).toBeInTheDocument();
    expect(screen.queryByText('לך · המזמין')).not.toBeInTheDocument();
    personalGender.value = null;
  });
  it('copies the personal canonical link', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    render(<AffiliateInviteCard />);
    fireEvent.click(screen.getByRole('button', { name: 'העתק קישור אישי' }));
    expect(writeText).toHaveBeenCalledWith('https://toraff.co.il/ref/INVITE7?utm_source=copy_link&utm_medium=share');
  });
  it('shares an encoded message with safe external navigation', () => {
    const open = vi.spyOn(window, 'open').mockReturnValue(null);
    render(<AffiliateInviteCard />);
    fireEvent.click(screen.getByRole('button', { name: 'וואטסאפ' }));
    expect(open).toHaveBeenCalledWith(expect.stringMatching(/^https:\/\/wa.me\/\?text=/), '_blank', 'noopener,noreferrer');
    fireEvent.click(screen.getByRole('button', { name: 'אימייל' }));
    expect(open).toHaveBeenLastCalledWith(expect.stringMatching(/^mailto:\?subject=/), '_blank', 'noopener,noreferrer');
  });
});