import { useState } from 'react';
import { X } from 'lucide-react';

/** Typing a comma or period turns the typed text into its own keyword tag. */
export function splitTagInput(text: string): { tags: string[]; rest: string } {
  const parts = text.split(/[,.،]/);
  const rest = parts.pop() ?? '';
  return { tags: parts.map(part => part.trim()).filter(Boolean), rest };
}

export function RequirementTagsInput({ id, tags, onChange, placeholder }: { id: string; tags: string[]; onChange: (tags: string[]) => void; placeholder?: string }) {
  const [text, setText] = useState('');
  const add = (items: string[]) => {
    const next = [...tags];
    for (const item of items) if (item && !next.includes(item)) next.push(item);
    if (next.length !== tags.length) onChange(next);
  };
  const commit = () => { const value = text.trim(); if (value) add([value]); setText(''); };
  return <div className="flex flex-wrap items-center gap-2 rounded-md border border-input bg-background p-2 focus-within:ring-2 focus-within:ring-ring" onClick={() => document.getElementById(id)?.focus()}>
    {tags.map(tag => <span key={tag} className="inline-flex max-w-full items-center gap-1 rounded-full bg-primary/10 px-3 py-1 text-base font-medium text-foreground">
      <span className="min-w-0 break-words">{tag}</span>
      <button type="button" className="shrink-0 rounded-full p-0.5 text-muted-foreground hover:bg-primary/20 hover:text-foreground" aria-label={`מחיקת ${tag}`} onClick={event => { event.stopPropagation(); onChange(tags.filter(item => item !== tag)); }}><X className="h-4 w-4" /></button>
    </span>)}
    <input id={id} dir="rtl" autoFocus aria-label="הוספת דרישה או מילת מפתח" className="min-w-32 flex-1 bg-transparent px-1 py-1 text-lg outline-hidden placeholder:text-muted-foreground" value={text} placeholder={tags.length ? '' : placeholder}
      onChange={event => { const { tags: created, rest } = splitTagInput(event.target.value); if (created.length) add(created); setText(rest); }}
      onKeyDown={event => {
        if (event.key === 'Enter') { event.preventDefault(); commit(); }
        else if (event.key === 'Backspace' && !text && tags.length) onChange(tags.slice(0, -1));
      }}
      onBlur={commit} />
  </div>;
}
