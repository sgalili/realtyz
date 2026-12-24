import { createLucideIcon } from 'lucide-react';

const PEN = 'translate(3.6 -0.4) scale(0.78)';

/** Digital signature: a diagonal pen (grip band and clicker) with a small scribble under its tip, a plain line icon like the rest. */
export const HandSignature = createLucideIcon('hand-signature', [
  ['path', { d: 'M21.174 6.812a1 1 0 0 0-3.986-3.987L3.842 16.174a2 2 0 0 0-.5.83l-1.321 4.352a.5.5 0 0 0 .623.622l4.353-1.32a2 2 0 0 0 .83-.497z', transform: PEN, key: 'pen' }],
  ['path', { d: 'm15 5 4 4', transform: PEN, key: 'grip' }],
  ['path', { d: 'M19.7 2.3l1.1-1.1', key: 'clicker' }],
  ['path', { d: 'M7 20.5c1.4-1.9 2.6-1.9 3.3 0s1.9 1.9 3.3 0 2.6-1.9 3.3 0', key: 'scribble' }],
]);
