import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import VoterAvatar from './VoterAvatar';

vi.mock('@/hooks/useDemoMode', () => ({ useDemoMode: () => ({ isDemoMode: false }) }));

describe('VoterAvatar name fallback', () => {
  it('shows two initials for a full name', () => {
    render(<VoterAvatar fullName="דנה לוי" />);
    expect(screen.getByText('דל')).toBeInTheDocument();
  });

  it('never uses a numeric zero as the avatar fallback', () => {
    render(<VoterAvatar fullName="0" />);
    expect(screen.queryByText('0')).not.toBeInTheDocument();
  });
});
