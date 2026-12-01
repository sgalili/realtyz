/** Upload bytes to WhatsApp first: recipient playback never relies on a short-lived storage URL. */
export async function uploadBrokerWhatsAppAudio(sender: { version: string; phoneNumberId: string; token: string }, file: Blob): Promise<string> {
  if (file.size < 1024 || file.size > 5 * 1024 * 1024) throw new Error('קובץ ההקלטה חסר או גדול מדי');
  const form = new FormData();
  form.set('messaging_product', 'whatsapp'); form.set('type', 'audio/mpeg');
  form.set('file', file, 'rita-demo.mp3');
  const response = await fetch(`https://graph.facebook.com/${sender.version}/${sender.phoneNumberId}/media`, {
    method: 'POST', headers: { Authorization: `Bearer ${sender.token}` }, body: form, signal: AbortSignal.timeout(30_000),
  });
  const raw = await response.text();
  if (!response.ok) { console.error('[broker-outreach-media]', response.status, raw.slice(0, 1500)); throw new Error(`העלאת ההקלטה לוואטסאפ נכשלה (${response.status})`); }
  const body = JSON.parse(raw) as { id?: string };
  if (!body.id) throw new Error('העלאת ההקלטה לא החזירה מזהה מדיה');
  return body.id;
}