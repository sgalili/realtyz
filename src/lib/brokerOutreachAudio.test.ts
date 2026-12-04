import { afterEach, describe, expect, it, vi } from 'vitest';
import { decodeCompleteBrokerAudio, generateCompleteBrokerAudio } from './brokerOutreachAudio.server';
import { uploadBrokerWhatsAppAudio } from './brokerOutreachMedia.server';

afterEach(() => vi.unstubAllGlobals());
const text = 'שלום שי. אני כאן בשבילך.';
const complete = { audio_base64: btoa('a'.repeat(320000)), alignment: { characters: Array.from(text), character_end_times_seconds: [15] } };
describe('complete and provider-hosted recording', () => {
  it('retains the entire completed audio rather than trimming its end', () => expect(decodeCompleteBrokerAudio(complete, text)).toHaveLength(320000));
  it('rejects truncated audio bytes even if the text alignment claims completion', () => expect(() => decodeCompleteBrokerAudio({ ...complete, audio_base64: btoa('a'.repeat(80000)) }, text)).toThrow('voice_incomplete'));
  it('rejects a generated recording missing the final sentence', () => expect(() => decodeCompleteBrokerAudio({ ...complete, alignment: { characters: Array.from('שלום שי.'), character_end_times_seconds: [5] } }, text)).toThrow('voice_incomplete'));
  it('rejects an incomplete download before audio can be uploaded', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify(complete), { headers: { 'content-length': '999999' } })));
    await expect(generateCompleteBrokerAudio(text, 'test')).rejects.toThrow('voice_incomplete');
  });
  it('accepts a complete decoded body when gzip length differs from encoded content-length', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify(complete), { headers: { 'content-length': '123', 'content-encoding': 'gzip' } })));
    await expect(generateCompleteBrokerAudio(text, 'test')).resolves.toHaveLength(320000);
  });
  it('uploads a downloadable MP3 as WhatsApp media rather than sending a signed link', async () => {
    const calls: { url: string; form: FormData }[] = [];
    vi.stubGlobal('fetch', vi.fn(async (url: string, init: RequestInit) => { calls.push({ url, form: init.body as FormData }); return Response.json({ id: 'hosted-recording' }); }));
    expect(await uploadBrokerWhatsAppAudio({ version: 'v25.0', phoneNumberId: 'official', token: 'test' }, new Blob([new Uint8Array(2048)], { type: 'audio/mpeg' }))).toBe('hosted-recording');
    expect(calls[0]?.url).toBe('https://graph.facebook.com/v25.0/official/media');
    expect((calls[0]?.form.get('file') as File).size).toBe(2048);
    expect(calls[0]?.form.get('type')).toBe('audio/mpeg');
  });
  it('retries a transient media upload failure without sending a recipient message', async () => {
    const fetchMock=vi.fn()
      .mockResolvedValueOnce(new Response('temporary',{status:500}))
      .mockResolvedValueOnce(Response.json({id:'recovered-media'}));
    vi.stubGlobal('fetch',fetchMock);
    await expect(uploadBrokerWhatsAppAudio({version:'v25.0',phoneNumberId:'official',token:'test'},new Blob([new Uint8Array(2048)],{type:'audio/mpeg'}))).resolves.toBe('recovered-media');
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(fetchMock.mock.calls.every(call=>String(call[0]).endsWith('/media'))).toBe(true);
  });
  it('fails safely when WhatsApp does not return an uploaded media ID', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => Response.json({})));
    await expect(uploadBrokerWhatsAppAudio({ version: 'v25.0', phoneNumberId: 'official', token: 'test' }, new Blob([new Uint8Array(2048)]))).rejects.toThrow('מזהה מדיה');
  });
});