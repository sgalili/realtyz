import { describe, expect, it, vi } from 'vitest';
import { personalGreenRequest, personalGreenGroups, personalGreenContacts, personalGreenContactDetails, personalGreenGroupDetails, personalGreenLinkedPhone, sendPersonalGreenCampaign } from './personalWhatsAppProvider.server';
const connection = { instance: '123456', token: 'test-token', phone: '972501111111' };
it('retains a real group photo and uses a clean empty value when unavailable', async () => {
  const request = vi.fn<typeof fetch>(async url => String(url).includes('/getAvatar/') ? Response.json({urlAvatar:'https://images.example/group.jpg'}) : Response.json({participants:[]}));
  expect((await personalGreenGroupDetails(connection,['120001@g.us'],request))[0]?.photo).toBe('https://images.example/group.jpg');
  expect((await personalGreenGroupDetails(connection,['120001@g.us'],async()=>Response.json({})))[0]?.photo).toBeNull();
});
function provider(state = 'authorized', backlog: unknown[] = [], phone = connection.phone) {
  return vi.fn<typeof fetch>(async (url) => {
    const method = String(url).split('/')[4];
    return Response.json(method === 'getStateInstance' ? { stateInstance: state } : method === 'getWaSettings' ? { wid: `${phone}@c.us` } : method === 'showMessagesQueue' ? backlog : method === 'getContacts' ? [{ id: '120001@g.us', name: 'קבוצה' }] : { idMessage: 'accepted-id' });
  });
}
describe('personal Green API campaign dispatch', () => {
  it('sends the explicitly attached file with its caption once', async () => {
    const request = provider();
    await sendPersonalGreenCampaign(connection, 'contact', '972501111111@c.us', 'פרטי הנכס', request, { urlFile: 'https://files.example/owned.pdf', fileName: 'נכס.pdf' });
    const sends = request.mock.calls.filter(([url]) => String(url).includes('/sendFileByUrl/'));
    expect(sends).toHaveLength(1);
    expect(JSON.parse(String(sends[0]?.[1]?.body))).toEqual({ chatId: '972501111111@c.us', caption: 'פרטי הנכס', urlFile: 'https://files.example/owned.pdf', fileName: 'נכס.pdf' });
    expect(request.mock.calls.some(([url]) => String(url).includes('/sendMessage/'))).toBe(false);
  });
  it('uses media status for an explicitly attached story image', async () => {
    const request = provider();
    await sendPersonalGreenCampaign(connection, 'status', 'status', 'סטורי', request, { urlFile: 'https://files.example/owned.jpg', fileName: 'נכס.jpg' });
    expect(request.mock.calls.filter(([url]) => String(url).includes('/sendMediaStatus/'))).toHaveLength(1);
    expect(request.mock.calls.some(([url]) => String(url).includes('/sendTextStatus/'))).toBe(false);
  });
  it('sends one group message using only the saved personal instance', async () => {
    const request = provider();
    expect(await sendPersonalGreenCampaign(connection, 'group', '120001@g.us', 'נכס חדש', request)).toBe('accepted-id');
    const sends = request.mock.calls.filter(([url]) => String(url).includes('/sendMessage/'));
    expect(sends).toHaveLength(1);
    expect(JSON.parse(String(sends[0]?.[1]?.body))).toEqual({ chatId: '120001@g.us', message: 'נכס חדש', linkPreview: false });
  });
  it('uses sendTextStatus rather than official Meta or direct messaging for Status', async () => {
    const request = provider(); await sendPersonalGreenCampaign(connection, 'status', 'status', 'סטורי חדש', request);
    expect(request.mock.calls.filter(([url]) => String(url).includes('/sendTextStatus/'))).toHaveLength(1);
    expect(request.mock.calls.some(([url]) => String(url).includes('/sendMessage/'))).toBe(false);
  });
  it.each(['yellowCard', 'blocked', 'notAuthorized'])('does not send when WhatsApp state is %s', async state => {
    const request = provider(state); await expect(sendPersonalGreenCampaign(connection, 'status', 'status', 'תוכן', request)).rejects.toThrow();
    expect(request.mock.calls).toHaveLength(1);
  });
  it('does not send when the provider has a backlog', async () => {
    const request = provider('authorized', [{ messageID: 'pending' }]); await expect(sendPersonalGreenCampaign(connection, 'status', 'status', 'תוכן', request)).rejects.toThrow();
    expect(request.mock.calls.filter(([url]) => String(url).includes('/sendTextStatus/'))).toHaveLength(0);
  });
  it('does not send after the linked phone changes', async () => {
    const request = provider('authorized', [], '972502222222'); await expect(sendPersonalGreenCampaign(connection, 'status', 'status', 'תוכן', request)).rejects.toThrow();
    expect(request.mock.calls).toHaveLength(2);
  });
  it('does not retry an ambiguous provider acceptance', async () => {
    const fallback = provider();
    const request = vi.fn<typeof fetch>(async (url, init) => String(url).includes('/sendTextStatus/') ? Response.json({}) : fallback(url, init));
    await expect(sendPersonalGreenCampaign(connection, 'status', 'status', 'תוכן', request)).rejects.toThrow();
    expect(request.mock.calls.filter(([url]) => String(url).includes('/sendTextStatus/'))).toHaveLength(1);
  }, 15000);
  it('does not issue a send when the live connection probe is explicitly rate limited', async () => {
    const request = vi.fn<typeof fetch>(async () => Response.json({ code: 429 }, { status: 429 }));
    await expect(sendPersonalGreenCampaign(connection, 'group', '120001@g.us', 'שלום לכולם', request)).rejects.toMatchObject({ reason: 'provider_rate_limit' });
    expect(request.mock.calls).toHaveLength(1);
    expect(request.mock.calls.some(([url]) => String(url).includes('/sendMessage/'))).toBe(false);
  });
  it('returns explicit send throttling without retrying inside the same dispatch', async () => {
    const normal = provider();
    const request = vi.fn<typeof fetch>(async (url, init) => String(url).includes('/sendMessage/') ? Response.json({ code: 429 }, { status: 429 }) : normal(url, init));
    await expect(sendPersonalGreenCampaign(connection, 'group', '120001@g.us', 'שלום לכולם', request)).rejects.toMatchObject({ reason: 'provider_rate_limit' });
    expect(request.mock.calls.filter(([url]) => String(url).includes('/sendMessage/'))).toHaveLength(1);
  });
});
describe('personal contact presentation', () => {
  it('retains all 11831 synced contacts and their available names/photos', async () => {
    const rows = Array.from({ length: 11831 }, (_, index) => ({ id: `97250${String(index).padStart(7, '0')}@c.us`, contactName: `איש קשר ${index}`, avatar: 'https://images.example/profile.jpg' }));
    const result = await personalGreenContacts(connection, async () => Response.json(rows));
    expect(result).toHaveLength(11831);
    expect(result[11830]).toEqual({ id: rows[11830]?.id, name: 'איש קשר 11830', photo: 'https://images.example/profile.jpg' });
  });
  it('retains all synced groups beyond 500, including archive status and photos', async () => {
    const rows = Array.from({ length: 700 }, (_, index) => ({ id: `${120001 + index}@g.us`, contactName: `קבוצה ${index}`, avatar: 'https://images.example/group.jpg', archived: index === 699 }));
    const result = await personalGreenGroups(connection, async () => Response.json(rows));
    expect(result).toHaveLength(700);
    expect(result[699]).toEqual({ id: '120700@g.us', name: 'קבוצה 699', photo: 'https://images.example/group.jpg', archived: true });
  });
  it('loads contact choices from the actual address book on the instance host', async () => {
    const request = vi.fn<typeof fetch>(async () => Response.json([{ id: '972501111111@c.us', name: 'דני כהן' }, { id: '120001@g.us', name: 'קבוצה' }]));
    expect(await personalGreenContacts(connection, request)).toEqual([{ id: '972501111111@c.us', name: 'דני כהן' }]);
    expect(request.mock.calls.map(([url]) => String(url).split('/')[4])).toEqual(['getContacts']);
    expect(new URL(String(request.mock.calls[0]?.[0])).hostname).toBe('1234.api.greenapi.com');
  });
  it('falls back to chats when the address book contains no contact choices', async () => {
    const request = vi.fn<typeof fetch>(async url => Response.json(String(url).includes('/getContacts/') ? [] : [{ id: '972501111111@c.us', name: 'דני כהן' }]));
    expect(await personalGreenContacts(connection, request)).toEqual([{ id: '972501111111@c.us', name: 'דני כהן' }]);
    expect(request.mock.calls.map(([url]) => String(url).split('/')[4])).toEqual(['getContacts', 'getChats']);
  });
  it('keeps a real address book beyond the old 2000 contact truncation', async () => {
    const rows = Array.from({ length: 2100 }, (_, index) => ({ id: `97250${String(index).padStart(7, '0')}@c.us`, name: `לקוח ${index}` }));
    const request = vi.fn<typeof fetch>(async () => Response.json(rows));
    expect(await personalGreenContacts(connection, request)).toHaveLength(2100);
  });
  it('rejects an embedded provider permission failure even with HTTP success', async () => {
    const request = vi.fn<typeof fetch>(async () => Response.json({ code: 403, message: 'restricted' }));
    await expect(personalGreenRequest(connection, 'getContacts', undefined, request)).rejects.toMatchObject({ reason: 'provider_permission_or_restriction' });
  });
  it('reads the WhatsApp display name and secure profile photo for the exact contact', async () => {
    const request = vi.fn<typeof fetch>(async (url) => {
      const method = String(url).split('/')[4];
      return Response.json(method === 'getContactInfo' ? { name: 'דני כהן' } : { urlAvatar: 'https://images.example/dani.jpg' });
    });
    const rows = await personalGreenContactDetails(connection, ['972501111111@c.us'], request);
    expect(rows).toEqual([{ id: '972501111111@c.us', name: 'דני כהן', photo: 'https://images.example/dani.jpg' }]);
    expect(request.mock.calls.map(([url]) => String(url).split('/')[4]).sort()).toEqual(['getAvatar', 'getContactInfo']);
  });
});
 describe('linked-number verification', () => {
  it('uses the WID when the provider returns an empty phone without adding device digits', () => {
    expect(personalGreenLinkedPhone({ phone: '', wid: '972546811841:12@c.us' })).toBe('972546811841');
  });
  it('uses the returned phone when present', () => {
    expect(personalGreenLinkedPhone({ phone: '+972 54-6811841', wid: '972501111111@c.us' })).toBe('972546811841');
  });
});

describe('uncertain sending reconciliation', () => {
  it('recovers a transport failure only from one current exact outgoing message without another send', async () => {
    const normal = provider();
    const request = vi.fn<typeof fetch>(async (url, init) => {
      if (String(url).includes('/sendMessage/')) throw new Error('connection closed after acceptance');
      if (String(url).includes('/lastOutgoingMessages/')) return Response.json([{ chatId: '120001@g.us', textMessage: 'שלום לכולם', idMessage: 'verified-current', timestamp: Math.floor(Date.now()/1000) }]);
      return normal(url, init);
    });
    expect(await sendPersonalGreenCampaign(connection,'group','120001@g.us','שלום לכולם',request)).toBe('verified-current');
    expect(request.mock.calls.filter(([url])=>String(url).includes('/sendMessage/'))).toHaveLength(1);
  });
  it('does not claim an older identical outgoing message confirms this send', async () => {
    vi.useFakeTimers();
    try {
      const normal=provider();const request=vi.fn<typeof fetch>(async(url,init)=>String(url).includes('/sendMessage/')?Response.json({}):String(url).includes('/lastOutgoingMessages/')?Response.json([{chatId:'120001@g.us',textMessage:'היי',idMessage:'old',timestamp:Math.floor(Date.now()/1000)-60}]):normal(url,init));
      const sending=sendPersonalGreenCampaign(connection,'group','120001@g.us','היי',request);
      const assertion=expect(sending).rejects.toMatchObject({reason:'uncertain_delivery_review'});
      await vi.runAllTimersAsync();await assertion;
      expect(request.mock.calls.filter(([url])=>String(url).includes('/sendMessage/'))).toHaveLength(1);
    } finally { vi.useRealTimers(); }
  });
  it('labels a failed connection read separately and never sends on its failure', async()=>{
    const request=vi.fn<typeof fetch>(async()=>{throw new Error('read timeout');});
    await expect(sendPersonalGreenCampaign(connection,'group','120001@g.us','היי',request)).rejects.toMatchObject({reason:'provider_read_unavailable'});
    expect(request).toHaveBeenCalledTimes(1);
  });
});

it('accepts a fresh outgoing ID after an ambiguous server error without repeating the message', async()=>{
  const normal=provider();const request=vi.fn<typeof fetch>(async(url,init)=>String(url).includes('/sendMessage/')?Response.json({error:'temporary'},{status:502}):String(url).includes('/lastOutgoingMessages/')?Response.json([{chatId:'120001@g.us',textMessage:'היי',idMessage:'fresh',timestamp:Math.floor(Date.now()/1000)}]):normal(url,init));
  expect(await sendPersonalGreenCampaign(connection,'group','120001@g.us','היי',request)).toBe('fresh');
  expect(request.mock.calls.filter(([url])=>String(url).includes('/sendMessage/'))).toHaveLength(1);
});
