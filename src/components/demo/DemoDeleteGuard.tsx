import { useEffect, useState } from 'react';
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';

const DELETE_WORDS = /מחק|מחיקה|למחיקה|לפח|הסרת|הסר /;

/** A delete control anywhere in the page: a trash icon, or a label that says delete. */
function isDeleteControl(target: EventTarget | null): HTMLElement | null {
  const el = target instanceof Element ? target.closest<HTMLElement>('button, [role="menuitem"], [role="button"], a') : null;
  if (!el || el.closest('[data-demo-delete-guard]')) return null;
  if (el.querySelector('svg.lucide-trash, svg.lucide-trash-2, svg.lucide-trash2')) return el;
  const label = `${el.getAttribute('aria-label') ?? ''} ${el.getAttribute('title') ?? ''} ${el.textContent ?? ''}`.trim();
  return label.length < 60 && DELETE_WORDS.test(label) ? el : null;
}

/** In the public demo every delete button, in any module, opens the same notice and nothing else (no peek at the content). */
export function DemoDeleteGuard() {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const stop = (event: Event) => {
      if (!isDeleteControl(event.target)) return;
      event.preventDefault();
      event.stopPropagation();
      event.stopImmediatePropagation();
      if (event.type === 'click') setOpen(true);
    };
    // Capture phase, before any handler of the page, so no confirmation or delete flow starts.
    for (const type of ['pointerdown', 'mousedown', 'pointerup', 'click'] as const) document.addEventListener(type, stop, true);
    return () => { for (const type of ['pointerdown', 'mousedown', 'pointerup', 'click'] as const) document.removeEventListener(type, stop, true); };
  }, []);
  return <Dialog open={open} onOpenChange={setOpen}>
    <DialogContent data-demo-delete-guard dir="rtl" className="w-[calc(100%-2rem)] max-w-sm rounded-2xl text-center" aria-describedby={undefined} onOpenAutoFocus={e => e.preventDefault()}>
      <div className="mx-auto mt-2 w-full rounded-xl border border-border p-5 text-center">
        <DialogTitle className="text-center text-lg font-bold">אין הרשאה למחיקה</DialogTitle>
        <p className="mt-2 text-center text-base text-muted-foreground">חשבון להדגמה בלבד</p>
      </div>
      <div className="flex justify-center"><Button type="button" variant="success" data-mode="solid" className="min-w-28" style={{ backgroundColor: '#16a34a', color: '#fff' }} onClick={() => setOpen(false)}>סגור</Button></div>
    </DialogContent>
  </Dialog>;
}
