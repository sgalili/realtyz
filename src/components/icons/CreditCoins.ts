import { createLucideIcon } from 'lucide-react';

/**
 * Credits: stacks of coins, one coin on top of the other (a tall stack and a short one), in line style.
 * Used wherever a credit amount is shown; the wallet page keeps its wallet.
 */
export const CreditCoins = createLucideIcon('credit-coins', [
  ['ellipse', { cx: '17.5', cy: '7.5', rx: '5', ry: '1.8', key: 'ttop' }],
  ['path', { d: 'M12.5 7.5v3a5 1.8 0 0 0 10 0v-3', key: 't0' }],
  ['path', { d: 'M12.5 10.5v3a5 1.8 0 0 0 10 0v-3', key: 't1' }],
  ['path', { d: 'M12.5 13.5v3a5 1.8 0 0 0 10 0v-3', key: 't2' }],
  ['path', { d: 'M12.5 16.5v3a5 1.8 0 0 0 10 0v-3', key: 't3' }],
  ['ellipse', { cx: '6.5', cy: '13.5', rx: '5', ry: '1.8', key: 'stop' }],
  ['path', { d: 'M1.5 13.5v3a5 1.8 0 0 0 10 0v-3', key: 's0' }],
  ['path', { d: 'M1.5 16.5v3a5 1.8 0 0 0 10 0v-3', key: 's1' }],
]);
