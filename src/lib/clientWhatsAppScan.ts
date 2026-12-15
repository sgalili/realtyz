import { z } from 'zod';
import { normalizePhoneForStorage } from './formatPhone';

/** The phrase each choice reads as inside the sentence "סריקה של ... ". */
export const WHATSAPP_SCAN_RANGES = [
  { value: 'since_last', days: null, label: 'מאז הסריקה הקודמת' },
  { value: '1', days: 1, label: 'היום האחרון' },
  { value: '2', days: 2, label: 'היומיים האחרונים' },
  { value: '3', days: 3, label: '3 הימים האחרונים' },
  { value: '4', days: 4, label: '4 הימים האחרונים' },
  { value: '7', days: 7, label: '7 הימים האחרונים' },
  { value: 'all', days: null, label: 'כל ההיסטוריה' },
] as const;

export type WhatsAppScanRange = (typeof WHATSAPP_SCAN_RANGES)[number]['value'];

/** "since_last" starts where the previous scan ended (7 days back when there was none). */
export function whatsappScanWindow(range: WhatsAppScanRange, now = new Date(), lastScanEnd?: Date | null) {
  if (range === 'since_last') {
    const start = lastScanEnd && lastScanEnd < now ? lastScanEnd : new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
    return { days: Math.max(1, Math.ceil((now.getTime() - start.getTime()) / (24 * 60 * 60 * 1000))), start, end: now };
  }
  const days = WHATSAPP_SCAN_RANGES.find(item => item.value === range)?.days;
  if (days === undefined) throw new Error('טווח הסריקה אינו תקין');
  return {
    days,
    start: days === null ? null : new Date(now.getTime() - days * 24 * 60 * 60 * 1000),
    end: now,
  };
}

export function whatsappChatId(phone: string | null | undefined) {
  const normalized = normalizePhoneForStorage(phone);
  return /^972\d{8,9}$/.test(normalized) ? `${normalized}@c.us` : null;
}

export type WhatsAppHistoryMessage = {
  id: string;
  chatId: string;
  direction: 'in' | 'out';
  sender: string | null;
  body: string;
  timestamp: string;
  typeMessage: string;
};

function record(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {};
}

const MEDIA_LABELS: Record<string, string> = {
  imageMessage: 'התקבלה תמונה',
  videoMessage: 'התקבל סרטון',
  audioMessage: 'התקבלה הודעה קולית',
  documentMessage: 'התקבל מסמך',
  stickerMessage: 'התקבל מדבקה',
  locationMessage: 'שותף מיקום',
  contactMessage: 'שותף איש קשר',
};

export function normalizeWhatsAppHistory(input: unknown, chatId: string, start: Date | null, end: Date): WhatsAppHistoryMessage[] {
  if (!Array.isArray(input)) return [];
  const messages: WhatsAppHistoryMessage[] = [];
  const seen = new Set<string>();
  for (const value of input) {
    const row = record(value);
    const id = String(row['idMessage'] ?? '');
    const seconds = Number(row['timestamp']);
    if (!id || seen.has(id) || !Number.isFinite(seconds) || seconds <= 0) continue;
    const date = new Date(seconds * 1000);
    if (date > end || (start && date < start)) continue;
    if (String(row['chatId'] ?? '') !== chatId) continue;
    const typeMessage = String(row['typeMessage'] ?? 'textMessage');
    const text = String(row['textMessage'] ?? row['caption'] ?? row['extendedTextMessage'] ?? '').trim();
    const body = (text || MEDIA_LABELS[typeMessage] || 'הודעה ללא טקסט').slice(0, 4000);
    const direction = String(row['type'] ?? '') === 'outgoing' || row['sendByApi'] === true ? 'out' : 'in';
    messages.push({
      id,
      chatId,
      direction,
      sender: String(row['senderName'] ?? row['senderId'] ?? '').slice(0, 200) || null,
      body,
      timestamp: date.toISOString(),
      typeMessage,
    });
    seen.add(id);
  }
  return messages.sort((a, b) => a.timestamp.localeCompare(b.timestamp));
}

export function transcriptForAnalysis(messages: WhatsAppHistoryMessage[], maxCharacters = 70_000) {
  const selected: WhatsAppHistoryMessage[] = [];
  let used = 0;
  for (let index = messages.length - 1; index >= 0 && selected.length < 400; index--) {
    const message = messages[index];
    if (!message) continue;
    const line = `${message.timestamp} ${message.direction === 'in' ? 'הלקוח' : 'המתווך'}: ${message.body}`;
    if (selected.length && used + line.length + 1 > maxCharacters) break;
    if (line.length > maxCharacters) continue;
    selected.unshift(message);
    used += line.length + 1;
  }
  return {
    messages: selected,
    transcript: selected.map(message => `${message.timestamp} ${message.direction === 'in' ? 'הלקוח' : 'המתווך'}: ${message.body}`).join('\n'),
  };
}

export const WHATSAPP_ANALYSIS_JSON_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  properties: {
    summary: { type: 'string' },
    tip: { type: 'string' },
    reply: { type: 'string' },
    tasks: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        properties: {
          title: { type: 'string' },
          due_at: { type: ['string', 'null'] },
          action_type: { type: 'string', enum: ['follow_up', 'call', 'meeting', 'property_search', 'property_matching', 'status_check', 'signature', 'reminder'] },
          evidence: { type: 'string' },
        },
        required: ['title', 'due_at', 'action_type', 'evidence'],
      },
    },
  },
  required: ['summary', 'tip', 'reply', 'tasks'],
} as const;

export const whatsappAnalysisSchema = z.object({
  summary: z.string().trim().min(1).max(5000),
  tip: z.string().trim().min(1).max(700),
  reply: z.string().trim().max(1000).optional().default(''),
  tasks: z.array(z.object({
    title: z.string().trim().min(2).max(180),
    due_at: z.string().max(50).nullable().refine(value => !value || Number.isFinite(new Date(value).getTime()), 'invalid_due_at'),
    action_type: z.enum(['follow_up', 'call', 'meeting', 'property_search', 'property_matching', 'status_check', 'signature', 'reminder']),
    evidence: z.string().trim().max(300),
  })).max(8),
});

export type WhatsAppScanTask = z.infer<typeof whatsappAnalysisSchema>['tasks'][number] & {
  id: string;
  status: 'suggested' | 'saved';
  scheduled_item_id: string | null;
};

export function withTaskIds(analysis: z.infer<typeof whatsappAnalysisSchema>, createId: () => string = () => crypto.randomUUID()): WhatsAppScanTask[] {
  return analysis.tasks.map(task => ({ ...task, id: createId(), status: 'suggested', scheduled_item_id: null }));
}

export const storedWhatsappTasksSchema = z.array(z.object({
  id: z.string().uuid(),
  title: z.string(),
  due_at: z.string().nullable(),
  action_type: z.enum(['follow_up', 'call', 'meeting', 'property_search', 'property_matching', 'status_check', 'signature', 'reminder']),
  evidence: z.string(),
  status: z.enum(['suggested', 'saved']),
  scheduled_item_id: z.string().uuid().nullable(),
}));
