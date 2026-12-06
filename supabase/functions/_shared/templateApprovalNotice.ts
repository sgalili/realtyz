import { genderText, profileGender } from './personalLanguage.ts';

export function templateApprovalNotice(gender: unknown) {
  return genderText(profileGender(gender), {
    male: 'ריטה: התבנית שלך אושרה על ידי Meta והיא מוכנה לשליחה. תוכל לבחור בה בקמפיין WhatsApp.',
    female: 'ריטה: התבנית שלך אושרה על ידי Meta והיא מוכנה לשליחה. תוכלי לבחור בה בקמפיין WhatsApp.',
    neutral: 'ריטה: התבנית שלך אושרה על ידי Meta והיא מוכנה לשליחה. תוכל לבחור בה בקמפיין WhatsApp.',
  });
}
export function customTemplateOwner(name: unknown): string | null {
  const match = /^toraff_campaign_([a-f0-9]{32})_[a-f0-9]{12}(?:_(?:male|female))?$/.exec(String(name));
  const value = match?.[1];
  return value ? `${value.slice(0,8)}-${value.slice(8,12)}-${value.slice(12,16)}-${value.slice(16,20)}-${value.slice(20)}` : null;
}
export function approvalNoticePayload(phone: string, owner: string, body: string) {
  return { phone_number: phone, tenant_id: owner, message: body, force_official: true };
}