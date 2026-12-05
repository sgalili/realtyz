import { expect, test } from 'vitest';
import { brokerStatusErrorDelay } from './brokerStatusPolling';
test('failed status polls back off to a one-minute cap', () => {
  expect([1, 2, 3, 4, 5, 9].map(brokerStatusErrorDelay)).toEqual([5000, 10000, 20000, 40000, 60000, 60000]);
});
