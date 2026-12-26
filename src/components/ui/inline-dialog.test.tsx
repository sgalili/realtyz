import { useState } from 'react';
import { describe, expect, it } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { dialogParts } from './inline-dialog';

function Form({ onClose }: { onClose: () => void }) {
  const [text, setText] = useState('');
  const D = dialogParts(true);
  return (
    <D.Root open onOpenChange={(open) => { if (!open) onClose(); }}>
      <D.Content>
        <input aria-label="note" value={text} onChange={(event) => setText(event.target.value)} />
      </D.Content>
    </D.Root>
  );
}

describe('inline dialog parts', () => {
  it('keeps the same field while typing, so focus is not lost', () => {
    render(<Form onClose={() => {}} />);
    const before = screen.getByLabelText('note');
    before.focus();
    fireEvent.change(before, { target: { value: 'א' } });
    fireEvent.change(screen.getByLabelText('note'), { target: { value: 'אב' } });
    const after = screen.getByLabelText('note');
    expect(after).toBe(before);
    expect(document.activeElement).toBe(after);
    expect((after as HTMLInputElement).value).toBe('אב');
  });
  it('closes through the inline X', () => {
    let closed = 0;
    render(<Form onClose={() => { closed += 1; }} />);
    fireEvent.click(screen.getByRole('button', { name: 'סגירה' }));
    expect(closed).toBe(1);
  });
});
