import { type ClientPageKind } from './clientTypePresentation';

export type SignatureClient = { id: string; full_name: string | null; phone_number: string; profile_picture_url?: string | null; lead_category?: string | null };
export function canPrepareSignature(client: SignatureClient | null) { return !!client?.id; }
export function filterSignatureClients(clients: SignatureClient[], search: string, category: ClientPageKind | 'all') {
  const text = search.trim().toLocaleLowerCase();
  const digits = text.replace(/\D/g, '');
  return clients.filter(client => (category === 'all' || client.lead_category === category) &&
    (!text || (client.full_name ?? '').toLocaleLowerCase().includes(text) || client.phone_number.includes(text) ||
      (!!digits && !/[^\d\s()+-]/.test(text) && client.phone_number.replace(/\D/g, '').includes(digits))));
}