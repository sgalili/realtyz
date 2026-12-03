export const SIGNATURE_TEMPLATE_NAMES = {
  request: 'rita_signature_request',
  managerSent: 'rita_signature_manager_sent',
  reminder: 'rita_signature_reminder',
  clientSigned: 'rita_signature_client_signed',
  managerSigned: 'rita_signature_manager_signed',
} as const;

export type SignatureTemplateName = typeof SIGNATURE_TEMPLATE_NAMES[keyof typeof SIGNATURE_TEMPLATE_NAMES];

/** Meta-ready Hebrew UTILITY definitions. Submit for approval before syncing and sending. */
export const SIGNATURE_TEMPLATE_DEFINITIONS: Array<{
  name: SignatureTemplateName;
  language: 'he';
  category: 'UTILITY';
  components: Array<{ type: 'BODY'; text: string }>;
}> = [
  { name: SIGNATURE_TEMPLATE_NAMES.request, language: 'he', category: 'UTILITY', components: [{ type: 'BODY', text: 'היי, זאת ריטה מטעם {{1}}. שלום {{2}}, המסמך "{{3}}" מוכן לחתימה דיגיטלית מאובטחת. לצפייה וחתימה: {{4}}' }] },
  { name: SIGNATURE_TEMPLATE_NAMES.managerSent, language: 'he', category: 'UTILITY', components: [{ type: 'BODY', text: 'היי, זאת ריטה. המסמך "{{1}}" נשלח ל{{2}} לחתימה דיגיטלית. קישור החתימה: {{3}}' }] },
  { name: SIGNATURE_TEMPLATE_NAMES.reminder, language: 'he', category: 'UTILITY', components: [{ type: 'BODY', text: 'היי, זאת ריטה. שלום {{1}}, תזכורת קצרה לסקור ולחתום על "{{2}}". לחתימה מאובטחת: {{3}}' }] },
  { name: SIGNATURE_TEMPLATE_NAMES.clientSigned, language: 'he', category: 'UTILITY', components: [{ type: 'BODY', text: 'היי, זאת ריטה. תודה {{1}}, קיבלתי את החתימה על "{{2}}". {{3}}' }] },
  { name: SIGNATURE_TEMPLATE_NAMES.managerSigned, language: 'he', category: 'UTILITY', components: [{ type: 'BODY', text: 'היי, זאת ריטה. התקבלה חתימה של {{1}} על "{{2}}". המסמך החתום שמור בכרטיס הלקוח.' }] },
];

export function isSignatureTemplateName(value: string): value is SignatureTemplateName {
  return (Object.values(SIGNATURE_TEMPLATE_NAMES) as string[]).includes(value);
}

/** A readable preview for the internal chat log; Meta still receives the template payload. */
export function renderSignatureTemplate(name: SignatureTemplateName, variables: Record<string, string>): string {
  const definition = SIGNATURE_TEMPLATE_DEFINITIONS.find(item => item.name === name);
  if (!definition) throw new Error('Unknown signature template');
  return definition.components[0]!.text.replace(/\{\{(\d+)\}\}/g, (_, key: string) => variables[key] ?? '');
}
