import { describe, expect, it } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { WhatsAppLinkSlider } from './WhatsAppLinkSlider';

describe('WhatsApp linking guide', () => {
  it('opens the full screen slider only on click and pages manually', () => {
    render(<WhatsAppLinkSlider />);
    expect(screen.queryByText('איך מחברים את הוואטסאפ האישי')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'פתיחת תמונה 1 במסך מלא' }));
    expect(screen.getByText('1 / 5')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'התמונה הבאה' }));
    expect(screen.getByText('2 / 5')).toBeInTheDocument();
  });
});
