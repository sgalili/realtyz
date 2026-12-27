import { createLucideIcon } from 'lucide-react';

/**
 * Credits: two overlapping coins in line style; the front coin is stamped with the four point star from the
 * centre of the TORAFF logo (the star inside the O). Used wherever a credit amount is shown; the wallet page keeps its wallet.
 */
export const CreditCoins = createLucideIcon('credit-coins', [
  ['circle', { cx: '8', cy: '8', r: '6', key: 'front' }],
  ['path', { d: 'M18.09 10.37A6 6 0 1 1 10.34 18', key: 'back' }],
  ['path', { d: 'M8 4.7Q8.55 7.45 11.3 8Q8.55 8.55 8 11.3Q7.45 8.55 4.7 8Q7.45 7.45 8 4.7Z', strokeWidth: '1.4', key: 'star' }],
]);
