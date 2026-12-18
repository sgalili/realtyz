/** One quick reply button; Meta limits the title to 20 characters. */
export type WhatsAppReplyButton = { id: string; title: string };
export type WhatsAppCta = { url: string; label: string };

/** Meta Cloud API interactive CTA URL message for an open customer-service window. */
export function whatsappCtaPayload(phone: string, message: string, cta?: WhatsAppCta, reply?: WhatsAppReplyButton) {
  if (reply && !cta) {
    return { messaging_product: 'whatsapp', to: phone, type: 'interactive', interactive: { type: 'button', body: { text: message }, action: { buttons: [{ type: 'reply', reply: { id: reply.id, title: reply.title } }] } } };
  }
  if (!cta) {
    return { messaging_product: 'whatsapp', to: phone, type: 'text', text: { body: message } };
  }
  return {
    messaging_product: 'whatsapp',
    to: phone,
    type: 'interactive',
    interactive: {
      type: 'cta_url',
      body: { text: message },
      action: { name: 'cta_url', parameters: { display_text: cta.label, url: cta.url } },
    },
  };
}

/** Providers without native buttons receive the same short URL as ordinary text. */
export function whatsappCtaFallbackText(message: string, cta?: WhatsAppCta, reply?: WhatsAppReplyButton) {
  if (reply && !cta) return `${message}\n\n${reply.title}: כתבו כן`;
  return cta ? `${message}\n\n${cta.label}:\n${cta.url}` : message;
}

/**
 * Rita's one-tap answers. The AI ends a reply with a line like [[בחירה: נכסים | לידים | קמפיין]]
 * (or [[בחירה מרובה: ...]]): up to 3 short options become reply buttons, 4 to 10 become a list.
 */
export function splitRitaChoices(reply: string): { text: string; choices: string[]; multi: boolean } {
  const m = reply.match(/\n*\[\[\s*בחירה( מרובה)?\s*:\s*([^\]]+)\]\]\s*$/);
  if (!m) return { text: reply.trim(), choices: [], multi: false };
  const choices = [...new Set(m[2].split('|').map(c => c.trim()).filter(Boolean))].slice(0, 10);
  return { text: reply.slice(0, m.index).trim(), choices, multi: !!m[1] };
}

export function whatsappChoicesPayload(phone: string, message: string, choices: string[], multi = false) {
  if (choices.length <= 3 && choices.every(c => c.length <= 20) && !multi) {
    return { messaging_product: 'whatsapp', to: phone, type: 'interactive', interactive: { type: 'button', body: { text: message }, action: { buttons: choices.map((title, i) => ({ type: 'reply', reply: { id: `rita-choice-${i + 1}`, title } })) } } };
  }
  return {
    messaging_product: 'whatsapp', to: phone, type: 'interactive',
    interactive: {
      type: 'list', body: { text: multi ? `${message}\n\nאפשר לבחור כמה, אחת בכל פעם.` : message },
      action: { button: 'בחירה', sections: [{ title: 'אפשרויות', rows: choices.map((c, i) => ({ id: `rita-choice-${i + 1}`, title: c.slice(0, 24), ...(c.length > 24 ? { description: c.slice(24, 96) } : {}) })) }] },
    },
  };
}

/** Providers without native buttons: the options as a short numbered list. */
export function whatsappChoicesFallbackText(message: string, choices: string[]) {
  return choices.length ? `${message}\n\n${choices.map((c, i) => `${i + 1}. ${c}`).join('\n')}` : message;
}

/**
 * A link Rita sends becomes a button: the AI writes [[כפתור: תווית | https://...]] at the end;
 * a reply with no tag and exactly one link of ours gets the button too, with a short label.
 */
export function splitRitaLink(reply: string): { text: string; cta?: WhatsAppCta } {
  const tag = reply.match(/\n*\[\[\s*כפתור\s*:\s*([^|\]]+)\|\s*([^\]\s]+)\s*\]\]\s*/);
  if (tag) {
    const url = /^https?:\/\//.test(tag[2]) ? tag[2] : `https://${tag[2]}`;
    return { text: (reply.slice(0, tag.index) + reply.slice(tag.index! + tag[0].length)).trim(), cta: { url: url.replace(/^http:/, 'https:'), label: tag[1].trim().slice(0, 20) } };
  }
  const links = reply.match(/(?:https?:\/\/)?(?:www\.)?toraff\.co\.il\/[^\s)]*/g) ?? [];
  if (links.length !== 1) return { text: reply.trim() };
  const raw = links[0];
  const text = reply.replace(raw, '').replace(/[:\s👉👈]+$/u, '').replace(/\n{3,}/g, '\n\n').trim();
  return { text, cta: { url: (/^https?:\/\//.test(raw) ? raw : `https://${raw}`).replace(/^http:/, 'https:'), label: /\/rita\b/.test(raw) ? 'שיחה עם ריטה' : 'לפתיחה' } };
}
