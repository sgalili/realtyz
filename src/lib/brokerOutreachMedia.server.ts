/** Upload bytes to WhatsApp first: recipient playback never relies on a short-lived storage URL. */
export async function uploadBrokerWhatsAppAudio(sender: { version: string; phoneNumberId: string; token: string }, file: Blob): Promise<string> {
  if (file.size < 1024 || file.size > 5 * 1024 * 1024) throw new Error('קובץ ההקלטה חסר או גדול מדי');
  const form = new FormData();
  form.set('messaging_product', 'whatsapp'); form.set('type', 'audio/mpeg');
  form.set('file', file, 'rita-demo.mp3');
  let lastError: Error | null = null;
  // Uploading media sends nothing to the recipient, so bounded retries are safe here.
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const response = await fetch(`https://graph.facebook.com/${sender.version}/${sender.phoneNumberId}/media`, {
        method: 'POST', headers: { Authorization: `Bearer ${sender.token}` }, body: form, signal: AbortSignal.timeout(30_000),
      });
      const raw = await response.text();
      if (!response.ok) {
        console.error('[broker-outreach-media]', response.status, raw.slice(0, 1500));
        lastError = new Error(`העלאת ההקלטה לוואטסאפ נכשלה (${response.status})`);
        if (response.status !== 429 && response.status < 500) throw lastError;
      } else {
        const body = JSON.parse(raw) as { id?: string };
        if (!body.id) throw new Error('העלאת ההקלטה לא החזירה מזהה מדיה');
        return body.id;
      }
    } catch (error) {
      lastError = error instanceof Error ? error : new Error(String(error));
      if (/העלאת ההקלטה לוואטסאפ נכשלה \((?!429|5)\)/.test(lastError.message) || lastError.message.includes('מזהה מדיה')) throw lastError;
    }
    if (attempt < 2) await new Promise(resolve => setTimeout(resolve, 200 * (attempt + 1)));
  }
  throw lastError ?? new Error('העלאת ההקלטה לוואטסאפ נכשלה');
}