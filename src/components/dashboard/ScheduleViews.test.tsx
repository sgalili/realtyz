import React, { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { ScheduleMonthGrid } from './ScheduleViews';
afterEach(cleanup);
function Example() {
  const [day, setDay] = useState<string | null>('2026-1-2');
  return <ScheduleMonthGrid items={[
    { id: 'a', at: '2026-01-02T12:00:00', label: 'second' },
    { id: 'b', at: '2026-01-03T12:00:00', label: 'third' },
  ]} monthCursor={new Date(2026, 0, 1)} openDay={day} onOpenDay={setDay}
    renderItem={item => <p key={item.id}>record-{item.id}</p>} />;
}
describe('calendar click scrolling', () => {
  it('does not scroll on mount, but scrolls after render for every click including reselection', () => {
    const records: string[] = [];
    const scroll = vi.fn(function(this: HTMLElement) { records.push(this.textContent ?? ''); });
    const previous = HTMLElement.prototype.scrollIntoView;
    HTMLElement.prototype.scrollIntoView = scroll;
    try {
      render(<Example />);
      expect(scroll).not.toHaveBeenCalled();
      fireEvent.click(screen.getByText('3', { selector: 'span' }).closest('button')!);
      expect(records).toEqual(['record-b']);
      fireEvent.click(screen.getByText('3', { selector: 'span' }).closest('button')!);
      expect(records).toEqual(['record-b', 'record-b']);
      fireEvent.click(screen.getByText('2', { selector: 'span' }).closest('button')!);
      expect(records).toEqual(['record-b', 'record-b', 'record-a']);
    } finally { HTMLElement.prototype.scrollIntoView = previous; }
  });
});
