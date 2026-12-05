import { useState } from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { ImportQuantityInput } from './ImportQuantityInput';

afterEach(cleanup);

it('allows the field to be cleared completely before typing 250', () => {
  const onChange = vi.fn();
  render(<ImportQuantityInput id="daily" value={120} min={1} max={500} onChange={onChange} />);
  const input = screen.getByRole('spinbutton');
  fireEvent.focus(input);
  fireEvent.change(input, { target: { value: '' } });
  expect(input).toHaveValue(null);
  expect(onChange).not.toHaveBeenCalled();
  fireEvent.change(input, { target: { value: '250' } });
  expect(input).toHaveValue(250);
  expect(onChange).toHaveBeenLastCalledWith(250);
});

it('accepts the new 1000 broker maximum and clamps only on blur', () => {
  const onChange = vi.fn();
  function Controlled() {
    const [value, setValue] = useState(100);
    return <ImportQuantityInput id="target" value={value} min={1} max={1000} onChange={next => { onChange(next); setValue(next); }} />;
  }
  render(<Controlled />);
  const input = screen.getByRole('spinbutton');
  fireEvent.focus(input);
  fireEvent.change(input, { target: { value: '' } });
  fireEvent.change(input, { target: { value: '1000' } });
  expect(input).toHaveValue(1000);
  expect(onChange).toHaveBeenLastCalledWith(1000);
  fireEvent.change(input, { target: { value: '1001' } });
  fireEvent.blur(input);
  expect(onChange).toHaveBeenLastCalledWith(1000);
  expect(input).toHaveValue(1000);
});
