import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { WhatsAppLinkSlider } from './WhatsAppLinkSlider';

vi.mock('@/components/ui/button', () => ({ Button: ({ variant: _variant, size: _size, ...props }: React.ButtonHTMLAttributes<HTMLButtonElement> & { variant?: string; size?: string }) => <button {...props} /> }));

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal('matchMedia', () => ({ matches: false }));
});
afterEach(() => { cleanup(); vi.useRealTimers(); vi.unstubAllGlobals(); });

describe('WhatsApp linking guide navigation', () => {
  it('advances only after four seconds', () => {
    render(<WhatsAppLinkSlider />);
    act(() => vi.advanceTimersByTime(3999));
    expect(screen.getByRole('button', { name: 'שלב 1' }).getAttribute('aria-current')).toBe('step');
    act(() => vi.advanceTimersByTime(1));
    expect(screen.getByRole('button', { name: 'שלב 2' }).getAttribute('aria-current')).toBe('step');
  });
  it('stays on the current slide while held and resumes after release', () => {
    render(<WhatsAppLinkSlider />);
    const surface = screen.getByRole('img').closest('.select-none');
    if (!surface) throw new Error('Missing press surface');
    fireEvent.pointerDown(surface);
    act(() => vi.advanceTimersByTime(12000));
    expect(screen.getByRole('button', { name: 'שלב 1' }).getAttribute('aria-current')).toBe('step');
    fireEvent.pointerUp(surface);
    act(() => vi.advanceTimersByTime(4000));
    expect(screen.getByRole('button', { name: 'שלב 2' }).getAttribute('aria-current')).toBe('step');
  });
  it('pages forward and back manually', () => {
    render(<WhatsAppLinkSlider />);
    fireEvent.click(screen.getByRole('button', { name: 'השלב הבא' }));
    expect(screen.getByRole('button', { name: 'שלב 2' }).getAttribute('aria-current')).toBe('step');
    fireEvent.click(screen.getByRole('button', { name: 'השלב הקודם' }));
    expect(screen.getByRole('button', { name: 'שלב 1' }).getAttribute('aria-current')).toBe('step');
  });
});