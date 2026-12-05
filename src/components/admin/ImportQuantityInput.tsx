import { useEffect, useState } from 'react';
import { ChevronDown, ChevronUp } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';

export function ImportQuantityInput({ id, value, min, max, onChange }: {
  id: string; value: number; min: number; max: number; onChange: (value: number) => void;
}) {
  const [text, setText] = useState(String(value));
  const [focused, setFocused] = useState(false);
  useEffect(() => { if (!focused) setText(String(value)); }, [value, focused]);
  const commit = (next: number) => {
    const bounded = Math.min(max, Math.max(min, Math.round(next)));
    onChange(bounded);
    setText(String(bounded));
  };
  return <div className="flex h-11 items-center gap-1 rounded-md border border-input bg-background px-1" dir="ltr">
    <Button type="button" variant="ghost" size="icon" className="h-9 w-9 shrink-0" disabled={value <= min} aria-label="הקטנת כמות" title="הקטנת כמות" onClick={() => commit(value - 1)}><ChevronDown className="h-4 w-4" /></Button>
    <Input id={id} type="number" inputMode="numeric" min={min} max={max} value={text} onFocus={() => setFocused(true)} onChange={event => {
      const raw = event.target.value;
      setText(raw);
      if (raw.trim() === '') return;
      const next = Number(raw);
      if (Number.isFinite(next)) onChange(Math.round(next));
    }} onBlur={() => { setFocused(false); commit(Number(text) || value); }} className="h-9 min-w-0 border-0 text-center text-base shadow-none [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none" />
    <Button type="button" variant="ghost" size="icon" className="h-9 w-9 shrink-0" disabled={value >= max} aria-label="הגדלת כמות" title="הגדלת כמות" onClick={() => commit(value + 1)}><ChevronUp className="h-4 w-4" /></Button>
  </div>;
}
