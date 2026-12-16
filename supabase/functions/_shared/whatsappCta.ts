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
