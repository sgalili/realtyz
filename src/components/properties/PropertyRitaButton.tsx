import { useEffect, useState } from 'react';
import { PROPERTY_CONTACT_OPTIONS_EVENT } from '@/lib/propertyContactOptions';
import { AutomationAvatar } from '@/components/AutomationAvatar';
import { RitaAutomationIcon } from '@/components/RitaAutomationIcon';
import type { LeadContactOptions } from '@/lib/leadTiers';
import { PROPERTY_RITA_EVENT, propertyAutomationVariants } from '@/lib/propertyAutomation';

/** Rita's state for the property's contact buttons; a number in the corner when the buttons are set differently. */
export function PropertyRitaFace({ options, size = 28 }: { options: LeadContactOptions | null | undefined; size?: number }) {
  const { first, count } = propertyAutomationVariants(options);
  return <span className="relative inline-flex">
    {first.mode === 'off' ? <RitaAutomationIcon mode="off" size={size} /> : <AutomationAvatar mode={first.mode} who={first.identity} size={size} />}
    {count > 1 && <span aria-hidden="true" className="absolute -right-1.5 -top-1.5 z-10 grid h-[18px] min-w-[18px] place-items-center rounded-full bg-destructive px-1 text-[11px] font-bold leading-none text-white">{count}</span>}
  </span>;
}

/** `beforeOpen` expands a folded property first; Rita's panel then opens in its tools. */
export function PropertyRitaButton({ listingId, options: initial, beforeOpen }: { listingId: string; options: LeadContactOptions | null | undefined; beforeOpen?: () => void }) {
  // Follows a save in the panel right away, without reloading the list.
  const [options, setOptions] = useState(initial);
  useEffect(() => { setOptions(initial); }, [initial]);
  useEffect(() => {
    const on = (event: Event) => { const d = (event as CustomEvent<{ listingId: string; options: LeadContactOptions }>).detail; if (d?.listingId === listingId) setOptions(d.options); };
    window.addEventListener(PROPERTY_CONTACT_OPTIONS_EVENT, on);
    return () => window.removeEventListener(PROPERTY_CONTACT_OPTIONS_EVENT, on);
  }, [listingId]);
  const { count } = propertyAutomationVariants(options);
  return <button type="button" aria-label={count > 1 ? `מענה אוטומטי לפניות בנכס (${count} הגדרות שונות)` : 'מענה אוטומטי לפניות בנכס'} title="מענה אוטומטי לפניות" className="inline-flex h-9 w-9 items-center justify-center rounded-md hover:bg-muted"
    onClick={event => { event.stopPropagation(); const open = () => window.dispatchEvent(new CustomEvent(PROPERTY_RITA_EVENT, { detail: { listingId } })); if (beforeOpen) { beforeOpen(); window.setTimeout(open, 500); } else open(); }}>
    <PropertyRitaFace options={options} />
  </button>;
}
