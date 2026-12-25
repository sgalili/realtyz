import { useEffect, useState } from 'react';

/** The inline add-property panel tells the page header it is open, and the header's back arrow walks it back. */
export const ADD_PROPERTY_STATE_EVENT = 'toraff:add-property-state';
export const ADD_PROPERTY_BACK_EVENT = 'toraff:add-property-back';
let current = false;
let currentTitle = 'הוספת נכס חדש';

/** title: what the panel shows right now (e.g. "ייבוא מיד 2"), so the page header always names the screen. */
export function announceAddProperty(open: boolean, title = 'הוספת נכס חדש') {
  current = open;
  currentTitle = title;
  window.dispatchEvent(new CustomEvent(ADD_PROPERTY_STATE_EVENT, { detail: { open, title } }));
}

export function useAddingPropertyTitle(): string {
  const [title, setTitle] = useState(currentTitle);
  useEffect(() => {
    const on = (e: Event) => setTitle((e as CustomEvent<{ title?: string }>).detail?.title || 'הוספת נכס חדש');
    window.addEventListener(ADD_PROPERTY_STATE_EVENT, on);
    setTitle(currentTitle);
    return () => window.removeEventListener(ADD_PROPERTY_STATE_EVENT, on);
  }, []);
  return title;
}

export function useAddingProperty(): boolean {
  const [open, setOpen] = useState(current);
  useEffect(() => {
    const on = (e: Event) => setOpen(!!(e as CustomEvent<{ open: boolean }>).detail?.open);
    window.addEventListener(ADD_PROPERTY_STATE_EVENT, on);
    setOpen(current);
    return () => window.removeEventListener(ADD_PROPERTY_STATE_EVENT, on);
  }, []);
  return open;
}
