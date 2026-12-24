import { createLucideIcon } from 'lucide-react';

/** Digital signature: a hand holding a pen over a signature line, drawn as a line icon like the rest. */
export const HandSignature = createLucideIcon('hand-signature', [
  ['path', { d: 'M2 21.5h9', key: 'line' }],
  ['path', { d: 'm3.5 18.5 7-7', key: 'pen' }],
  ['path', { d: 'm3.5 18.5-.5 1.5 1.5-.5', key: 'nib' }],
  ['path', { d: 'M10.5 11.5 9.6 10.6a1.4 1.4 0 0 1 0-2L14 4.3c.8-.8 1.8-1.3 3-1.3h4.5', key: 'top' }],
  ['path', { d: 'M21.5 11h-3.5l-3.2 3.2a1.4 1.4 0 0 1-2 0l-2.3-2.3', key: 'bottom' }],
  ['path', { d: 'M13.2 7.2l2.6 2.6', key: 'k1' }],
  ['path', { d: 'M15.5 5.2l2.4 2.4', key: 'k2' }],
]);
