import { expect, it } from 'vitest';
import { canPrepareSignature, filterSignatureClients, type SignatureClient } from './signatureClientSelection';
const clients: SignatureClient[] = ['seller', 'buyer', 'landlord', 'renter'].map((lead_category, index) => ({ id: String(index), full_name: `לקוח ${index}`, phone_number: `054681184${index}`, lead_category }));
it('requires a selected client before preparing or uploading a signature document', () => {
  expect(canPrepareSignature(null)).toBe(false);
  expect(canPrepareSignature(clients[0] ?? null)).toBe(true);
});
it('includes every client by default and filters all four requested client categories', () => {
  expect(filterSignatureClients(clients, '', 'all')).toHaveLength(4);
  for (const category of ['seller', 'buyer', 'landlord', 'renter'] as const) {
    expect(filterSignatureClients(clients, '', category).map(client => client.lead_category)).toEqual([category]);
  }
});