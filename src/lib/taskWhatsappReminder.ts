export const TASK_WHATSAPP_RECIPIENT_OPTIONS = [
  { value: 'none', label: 'ללא תזכורת וואטסאפ' },
  { value: 'client', label: 'תזכורת ללקוח' },
  { value: 'owner', label: 'תזכורת למתווך' },
] as const;

export type TaskWhatsappRecipient = typeof TASK_WHATSAPP_RECIPIENT_OPTIONS[number]['value'];

export function buildTaskWhatsappReminder(input: {
  recipient: Exclude<TaskWhatsappRecipient, 'none'>;
  recipientName?: string | null;
  leadName?: string | null;
  title: string;
  scheduledFor: string;
}) {
  const when = new Intl.DateTimeFormat('he-IL', {
    timeZone: 'Asia/Jerusalem',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(input.scheduledFor));
  if (input.recipient === 'client') {
    return `שלום ${input.leadName || input.recipientName || ''},\nתזכורת מהמשרד: ${input.title}\nמועד: ${when}`;
  }
  return `תזכורת מטלה${input.leadName ? ` עבור ${input.leadName}` : ''}:\n${input.title}\nמועד: ${when}`;
}
