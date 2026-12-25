/** The demo's personal WhatsApp campaigns: three sent launches with real looking receipts, read only. */
import { demoContactIdentities } from './demoIdentities';
import type { PersonalWaCampaignCard, PersonalWaRecipient, PersonalWaRecipientStatus } from './personalWaCampaignCards';

const ago = (minutes: number) => new Date(Date.now() - minutes * 60000).toISOString();
const STATUSES: PersonalWaRecipientStatus[] = ['read', 'read', 'delivered', 'read', 'delivered', 'sent', 'read', 'delivered'];

function card(batch: string, name: string, body: string, minutes: number, people: typeof demoContactIdentities[number][], replied: number): PersonalWaCampaignCard {
  const recipients: PersonalWaRecipient[] = people.map((p, i) => ({ ref: `${p.phone}@c.us`, name: p.name, status: STATUSES[i % STATUSES.length]!, leadId: null, messageId: null }));
  const read = recipients.filter(r => r.status === 'read').length;
  const delivered = recipients.filter(r => r.status === 'delivered').length + read;
  return {
    batch, instanceId: 'demo-instance', name, kind: 'contact', body, createdAt: ago(minutes + 3), nextAt: null, lastSentAt: ago(minutes), status: 'sent', section: 'sent',
    total: recipients.length, pending: 0, sending: 0, sent: recipients.length, delivered, read, failed: 0, cancelled: 0, replied,
    targets: recipients.map(r => r.ref), recipients, errors: [], followup: { mode: 'semi', identity: 'self' },
  };
}

export function demoPersonalWaCards(): PersonalWaCampaignCard[] {
  const buyers = demoContactIdentities.filter(c => c.kind === 'buyer');
  const renters = demoContactIdentities.filter(c => c.kind === 'renter');
  const sellers = demoContactIdentities.filter(c => c.kind === 'seller');
  return [
    card('demo-wa-1', 'דירת 4 חדרים בירוקה, כפר סבא', 'היי [שם_פרטי], נכנסה דירת 4 חדרים בירוקה בכפר סבא שמתאימה בדיוק למה שחיפשת. רוצה שאשלח תמונות ונקבע סיור?', 95, buyers, 2),
    card('demo-wa-2', 'דירות להשכרה ברעננה', 'היי [שם_פרטי], יש לי שתי דירות חדשות להשכרה ברעננה, פנויות מהחודש הבא. מתי נוח לך לראות?', 60 * 26, renters, 1),
    card('demo-wa-3', 'הערכת שווי חינם לבעלי נכסים', 'היי [שם_פרטי], המחירים בשכונה שלך עלו לאחרונה. אשמח להכין לך הערכת שווי מעודכנת בלי עלות.', 60 * 50, sellers, 3),
  ];
}
