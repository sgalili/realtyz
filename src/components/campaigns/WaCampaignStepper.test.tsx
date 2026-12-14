import { describe, expect, it, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { WaCampaignStepper } from './WaCampaignStepper';

const steps = ['יעד', 'נמענים', 'תוכן', 'שליחה'];

describe('WaCampaignStepper links', () => {
  it('shows previous and next only when given', () => {
    const prev = vi.fn(); const next = vi.fn();
    const { rerender } = render(<WaCampaignStepper steps={steps} current={2} done={[true, true, false, false]} onOpen={() => {}} onPrev={prev} onNext={next} />);
    fireEvent.click(screen.getByRole('button', { name: 'לשלב הקודם' }));
    fireEvent.click(screen.getByRole('button', { name: 'לשלב הבא' }));
    expect(prev).toHaveBeenCalledOnce(); expect(next).toHaveBeenCalledOnce();
    rerender(<WaCampaignStepper steps={steps} current={0} done={[false, false, false, false]} onOpen={() => {}} />);
    expect(screen.queryByRole('button', { name: 'לשלב הקודם' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'לשלב הבא' })).toBeNull();
  });
});
