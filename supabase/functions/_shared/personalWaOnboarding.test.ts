import { assertEquals } from 'https://deno.land/std@0.224.0/assert/mod.ts';
import { isPersonalWaSetupRequest, personalWaSetupReply, personalWaSetupRequest } from './personalWaOnboarding.ts';

Deno.test('personal WhatsApp deep link carries the entered number and is recognized exactly', () => {
  const request = personalWaSetupRequest('0522854638');
  assertEquals(request.includes('052-2854638'), true);
  assertEquals(isPersonalWaSetupRequest(request), true);
  assertEquals(isPersonalWaSetupRequest('היי ריטה, אשמח לפרטים'), false);
});

Deno.test('Rita personal WhatsApp reply covers benefits and safe use without claiming connection', () => {
  const reply = personalWaSetupReply();
  for (const required of ['קבוצות WhatsApp', 'סטטוסים', 'מצב אוטומטי', 'תקשורת שוטפת', 'קמפיינים המוניים', 'מדריך הפעילות הבטוחה', 'קוד או QR']) {
    assertEquals(reply.includes(required), true);
  }
  assertEquals(reply.includes('הוואטסאפ האישי מחובר'), false);
});
