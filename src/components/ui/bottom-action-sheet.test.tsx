import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { BottomActionSheet } from './bottom-action-sheet';

afterEach(cleanup);

describe('BottomActionSheet dismissal', () => {
  it('closes from a handle click', () => {
    const onOpenChange = vi.fn();
    render(<BottomActionSheet open onOpenChange={onOpenChange} title="תזמון שליחות"><div>תוכן</div></BottomActionSheet>);
    fireEvent.click(screen.getByRole('button', { name: 'סגירת תזמון שליחות בלחיצה או בגרירה מטה' }));
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it('closes after a downward handle drag but not an upward drag', () => {
    const onOpenChange = vi.fn();
    render(<BottomActionSheet open onOpenChange={onOpenChange} title="כללי שימוש בטוח"><div>תוכן</div></BottomActionSheet>);
    const handle = screen.getByRole('button', { name: 'סגירת כללי שימוש בטוח בלחיצה או בגרירה מטה' });
    const pointer = (type: string, clientY: number) => fireEvent(handle, new MouseEvent(type, { bubbles: true, clientY }));
    pointer('pointerdown', 100);
    pointer('pointermove', 60);
    pointer('pointerup', 60);
    expect(onOpenChange).not.toHaveBeenCalled();
    pointer('pointerdown', 100);
    pointer('pointermove', 180);
    pointer('pointerup', 180);
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });
});

it('keeps handle-only settings open on Escape and closes on handle click', () => {
  const onOpenChange = vi.fn();
  render(<BottomActionSheet open handleOnly onOpenChange={onOpenChange} title="הגדרות"><div>תוכן</div></BottomActionSheet>);
  fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape', code: 'Escape' });
  expect(onOpenChange).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: 'סגירת הגדרות בלחיצה על הידית' }));
  expect(onOpenChange).toHaveBeenCalledExactlyOnceWith(false);
});
