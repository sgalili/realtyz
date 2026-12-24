import { useEffect, useState } from 'react';

/** The inline add-property panel tells the page header it is open, and the header's back arrow walks it back. */
export const ADD_PROPERTY_STATE_EVENT = 'toraff:add-property-state';
export const ADD_PROPERTY_BACK_EVENT = 'toraff:add-property-back';
let current = false;

export function announceAddProperty(open: boolean) {
  current = open;
  window.dispatchEvent(new CustomEvent(ADD_PROPERTY_STATE_EVENT, { detail: { open } }));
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
