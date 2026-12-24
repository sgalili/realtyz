import { createLucideIcon } from 'lucide-react';

const PEN = 'translate(3.4 0.6) scale(0.74)';

/** Digital signature: a diagonal pen (grip along its length, clicker on top, a thin line at the nib) with a small scribble under its tip. */
export const HandSignature = createLucideIcon('hand-signature', [
  ['path', { d: 'M21.174 6.812a1 1 0 0 0-3.986-3.987L3.842 16.174a2 2 0 0 0-.5.83l-1.321 4.352a.5.5 0 0 0 .623.622l4.353-1.32a2 2 0 0 0 .83-.497z', transform: PEN, key: 'pen' }],
  ['path', { d: 'M16.58 7.42 12.38 11.62', transform: PEN, key: 'grip' }],
  ['path', { d: 'M1.5 22.5 0.4 23.6', transform: PEN, strokeWidth: '1.4', key: 'nib' }],
  ['path', { d: 'M21.8 2.2 23.2 0.8', transform: PEN, key: 'clicker' }],
  ['path', { d: 'M7 20.8c1.4-1.9 2.6-1.9 3.3 0s1.9 1.9 3.3 0 2.6-1.9 3.3 0', key: 'scribble' }],
]);
