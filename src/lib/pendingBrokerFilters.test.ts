import { expect, it } from 'vitest';
import { matchesPendingBroker, pendingBrokerCounts, type PendingBrokerFacts } from './pendingBrokerFilters';
import type { DiscoveryRowState } from './brokerDiscoveryPriority';

const rows: PendingBrokerFacts[] = [
  { user_id: 'a', whatsapp_phone: '972501234567', license_verified: true, gender: 'male' },
  { user_id: 'b', license_verified: false, gender: null },
  { user_id: 'c', license_verified: false, registry_no_match: true, gender: 'female' },
  { user_id: 'd', license_verified: true, gender: null },
];
const states = new Map<string, DiscoveryRowState>([['b', { broker_id: 'b', source_status: 'pending' }]]);
it('counts missing WhatsApp numbers from saved contacts only', () => expect(pendingBrokerCounts(rows, states).missing).toBe(3));
it('counts located WhatsApp numbers', () => expect(pendingBrokerCounts(rows, states).found).toBe(1));
it('counts only missing numbers in the active lookup queue', () => expect(pendingBrokerCounts(rows, states).waiting).toBe(1));
it('counts all unverified accounts', () => expect(pendingBrokerCounts(rows, states).unverified).toBe(2));
it('counts verified accounts only', () => expect(pendingBrokerCounts(rows, states).verified).toBe(2));
it('counts persistent verification failures', () => expect(pendingBrokerCounts(rows, states).failed).toBe(1));
it('counts unknown genders regardless of verification', () => expect(pendingBrokerCounts(rows, states).gender).toBe(2));
it('selecting a filter returns its matching accounts without mutation', () => {
  expect(rows.filter(row => matchesPendingBroker(row, 'gender', states)).map(row => row.user_id)).toEqual(['b', 'd']);
  expect(rows.length).toBe(4);
});
it('counts update immediately after a saved change', () => {
  const next = rows.map(row => row.user_id === 'b' ? { ...row, gender: 'female', whatsapp_phone: '972509999999' } : row);
  expect(pendingBrokerCounts(next, states).gender).toBe(1);
  expect(pendingBrokerCounts(next, states).found).toBe(2);
  expect(pendingBrokerCounts(next, states).waiting).toBe(0);
});
it('filters active notes and updates the count after completion', () => {
  const active = rows.map(row => ({ ...row, active_note: row.user_id === 'b' }));
  expect(pendingBrokerCounts(active, states).note).toBe(1);
  expect(active.filter(row => matchesPendingBroker(row, 'note', states)).map(row => row.user_id)).toEqual(['b']);
  expect(pendingBrokerCounts(active.map(row => ({ ...row, active_note: false })), states).note).toBe(0);
});