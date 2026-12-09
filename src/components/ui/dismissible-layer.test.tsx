import { act, fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { useState } from 'react';
import { Dialog, DialogContent, DialogTitle, DialogTrigger } from './dialog';
import { AlertDialog, AlertDialogContent, AlertDialogTitle, AlertDialogTrigger } from './alert-dialog';
import { dismissOuterLayerOnly } from './dismissible-layer';

function WorkingDialog({ confirmation = false }: { confirmation?: boolean }) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState('pending');
  const Root = confirmation ? AlertDialog : Dialog;
  const Content = confirmation ? AlertDialogContent : DialogContent;
  const Title = confirmation ? AlertDialogTitle : DialogTitle;
  const Trigger = confirmation ? AlertDialogTrigger : DialogTrigger;
  return <><Root open={open} onOpenChange={value => { if (!busy) setOpen(value); }}>
    <Trigger>Open</Trigger><Content aria-describedby={undefined} onInteractOutside={event => event.preventDefault()}>
      <Title>Operation</Title><button onClick={() => { setBusy(true); setTimeout(() => { setResult('finished'); setBusy(false); setOpen(false); }, 100); }}>Start</button>
    </Content></Root><output>{result}</output></>;
}
describe('dismissal is independent from ongoing work', () => {
  it.each([false, true])('X dismisses even when a caller refuses closing during work, confirmation=%s', async confirmation => {
    vi.useFakeTimers();
    render(<WorkingDialog confirmation={confirmation} />);
    fireEvent.click(screen.getByText('Open'));
    fireEvent.click(screen.getByText('Start'));
    fireEvent.click(screen.getByRole('button', {name:'סגירה'}));
    expect(screen.queryByText('Operation')).not.toBeInTheDocument();
    await act(async () => { vi.advanceTimersByTime(100); });
    expect(screen.getByText('finished')).toBeInTheDocument();
    expect(document.body.style.pointerEvents).not.toBe('none');
    vi.useRealTimers();
  });
});

describe('nested portaled select', () => {
  it('prevents parent dismissal when the selected option belongs to a portaled layer', () => {
    document.body.innerHTML = '<div data-radix-popper-content-wrapper><button id="option">אישה</button></div>';
    const event = { defaultPrevented: false, preventDefault: vi.fn(), target: document.getElementById('option') };
    const dismiss = vi.fn();
    dismissOuterLayerOnly(event, dismiss);
    expect(event.preventDefault).toHaveBeenCalledOnce();
    expect(dismiss).not.toHaveBeenCalled();
  });
});

describe('outside dismissal', () => {
  it('respects a prevented outside interaction without cancelling completion', async () => {
    vi.useFakeTimers();
    render(<WorkingDialog confirmation />);
    fireEvent.click(screen.getByText('Open'));
    fireEvent.click(screen.getByText('Start'));
    const overlay = document.querySelector('[data-radix-popper-content-wrapper]') ?? document.querySelector('[data-state="open"].fixed.inset-0');
    if (!overlay) throw new Error('Missing overlay');
    fireEvent.pointerDown(overlay);
    expect(screen.getByText('Operation')).toBeInTheDocument();
    await act(async () => { vi.advanceTimersByTime(100); });
    expect(screen.getByText('finished')).toBeInTheDocument();
    expect(screen.queryByText('Operation')).not.toBeInTheDocument();
    vi.useRealTimers();
  });
});
