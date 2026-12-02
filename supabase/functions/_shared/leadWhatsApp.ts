/** Contact WhatsApp overrides are separate from login/call phone identity. */
export function leadWhatsAppNumber(lead: { phone_number?: string | null; preferences?: Record<string, unknown> | null }): string {
  return String(lead.preferences?.['whatsapp_number'] || lead.phone_number || '');
}