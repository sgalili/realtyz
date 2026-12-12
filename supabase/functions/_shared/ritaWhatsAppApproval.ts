export const RITA_WHATSAPP_APPROVAL_RULE = 'כלל מחייב: בקשת תזכורת, בדיקה או עדכון אינה אישור לשליחת וואטסאפ. לפני כל הודעה ללקוח או לקבוצה שאלי האם לשלוח עכשיו לנמען המדויק, הציגי את התוכן המלא והמתיני לאישור מפורש. execute_now או confirmed של המודל אינם אישור משתמש. ללא אישור שמור מותר להכין טיוטה בלבד.';
export type RitaWhatsAppApproval = { target: string; content: string; phone?: string };
export function exactRitaWhatsAppApproval(approval: RitaWhatsAppApproval | undefined, target: string, content: string) {
  return !!approval && approval.target === target && approval.content === content && content.trim().length > 0;
}