import { act, fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import PropertyGallerySlider from './PropertyGallerySlider';

vi.mock('@/components/properties/ImageSequenceDialog', () => ({ ImageSequenceDialog: ({ current }: { current: string | null }) => current ? <img alt="enlarged" src={current} /> : null }));
beforeEach(() => { HTMLElement.prototype.scrollTo = vi.fn(); });
describe('shared property image navigation', () => {
  it('auto-advances every 4 seconds in a loop and pauses while held', () => {
    vi.useFakeTimers();
    const { container } = render(<PropertyGallerySlider compact photos={['one.jpg','two.jpg']} alt="property" />);
    act(() => { vi.advanceTimersByTime(3999); });
    expect(screen.getByText('1/2')).toBeInTheDocument();
    act(() => { vi.advanceTimersByTime(1); });
    expect(screen.getByText('2/2')).toBeInTheDocument();
    act(() => { vi.advanceTimersByTime(4000); });
    expect(screen.getByText('1/2')).toBeInTheDocument();
    const track = container.querySelector('[data-property-gallery]')!;
    fireEvent.pointerDown(track, { clientX: 10, clientY: 10 });
    act(() => { vi.advanceTimersByTime(12000); });
    expect(screen.getByText('1/2')).toBeInTheDocument();
    fireEvent.pointerUp(track, { clientX: 10, clientY: 10 });
    act(() => { vi.advanceTimersByTime(4000); });
    expect(screen.getByText('2/2')).toBeInTheDocument();
    vi.useRealTimers();
  });
  it('advances and wraps without opening the parent property', () => {
    const open = vi.fn();
    render(<div onClick={open}><PropertyGallerySlider compact photos={['one.jpg','two.jpg']} alt="property" /></div>);
    fireEvent.click(screen.getByRole('button', { name: 'תמונה הבאה' }));
    expect(screen.getByText('2/2')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'תמונה הבאה' }));
    expect(screen.getByText('1/2')).toBeInTheDocument();
    expect(open).not.toHaveBeenCalled();
  });
  it('selects thumbnails and enlarges the selected photo', () => {
    render(<PropertyGallerySlider photos={['one.jpg','two.jpg']} alt="property" />);
    fireEvent.click(screen.getByRole('button', { name: 'תמונה 2' }));
    expect(screen.getByRole('button', { name: 'תמונה 2' })).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(screen.getByRole('button', { name: 'הגדלת תמונה 2' }));
    expect(screen.getByAltText('enlarged')).toHaveAttribute('src', 'two.jpg');
  });
  it('keeps favorite and sharing actions available without photos', () => {
    const favorite = vi.fn(), share = vi.fn();
    render(<PropertyGallerySlider photos={[]} alt="property" onFavorite={favorite} share={<button onClick={share}>share</button>} />);
    fireEvent.click(screen.getByRole('button', { name: 'שמירה במועדפים' }));
    fireEvent.click(screen.getByRole('button', { name: 'share' }));
    expect(favorite).toHaveBeenCalledOnce();
    expect(share).toHaveBeenCalledOnce();
  });
});