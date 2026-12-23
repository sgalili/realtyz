import { resolveLeadGender } from '@/lib/hebrewGender';
import { ChevronDown } from 'lucide-react';
import { BuyerMatchingSummaryLink } from '@/components/leads/BuyerMatchingSummaryLink';
import { Bot, CircleDot, MessageSquareText, PhoneCall, Search, Signpost, type LucideIcon } from 'lucide-react';

type ChatLine = { role?: string | null; content?: string | null; message?: string | null };
type Msg = { direction?: string | null; sender_type?: string | null; content?: string | null; created_at?: string | null };

const SOURCE: Record<string, string> = { whatsapp: 'וואטסאפ', facebook: 'פייסבוק', instagram: 'אינסטגרם', homely: 'הומלי', yad2: 'יד2', email: 'אימייל', sms: 'SMS', form: 'טופס פנייה', phone: 'שיחת טלפון', manual: 'ידנית', import: 'ייבוא' };
const STATUS: Record<string, string> = { touring: 'בסיור נכסים', cold: 'לקוח קר', lead: 'לקוח קר', contacted: 'נוצר קשר', qualified: 'ליד מוסמך', active: 'ליד מוסמך', negotiation: 'במשא ומתן', closed: 'נסגר', supporter: 'נסגר', voted: 'נסגר', inactive: 'לא רלוונטי' };
const PROPERTY_TYPES: Record<string,string> = {apartment:'דירה',house:'בית פרטי',penthouse:'פנטהאוז',duplex:'דופלקס',land:'מגרש',office:'משרד'};

function sourceOf(lead: any): string {
  const p = lead?.preferences ?? {};
  const raw = String(p.source || lead?.source || lead?.channel || lead?.platform || '').toLowerCase();
  const hit = Object.keys(SOURCE).find((k) => raw.includes(k));
  return hit ? SOURCE[hit] ?? 'ידנית' : raw ? raw : 'ידנית';
}

/** One-glance summary at the top of the lead sheet, from data already loaded for the lead. */
export function LeadSnapshot({ lead, chat, messages }: { lead: any; chat?: ChatLine[] | null; messages?: Msg[] | null }) {
  const p = lead?.preferences ?? {};
  const female = resolveLeadGender(lead) === 'female';
  const chatRows = chat ?? [];
  const msgRows = messages ?? [];
  const ritaHandled = !!lead?.ai_autopilot || chatRows.some((m) => m.role === 'assistant') || msgRows.some((m) => m.sender_type === 'ai');
  const status = String(lead?.lead_stage || lead?.status || '');
  const outcome = String(lead?.interaction_outcome ?? '');
  const closed = ['closed', 'supporter', 'voted', 'inactive'].includes(status) || ['won', 'lost', 'closed_won', 'closed_lost'].includes(outcome);
  const lastInbound = [...msgRows].reverse().find((m) => m.direction !== 'outbound');
  const lastAny = msgRows[msgRows.length - 1];
  const followUp = !closed && (!!p.callback_requested || !!lead?.next_follow_up_at || (!!lastInbound && lastAny === lastInbound));
  const looking = [
    lead?.deal_type === 'rent' ? 'שכירות' : lead?.deal_type === 'sale' ? 'קנייה' : null,
    PROPERTY_TYPES[String(p.property_type)] ?? p.property_type, p.rooms ? `${p.rooms} חדרים` : null, lead?.city || p.city,
    p.budget ? `עד ₪${Number(p.budget).toLocaleString('he-IL')}` : null,
  ].filter(Boolean).join(' · ') || lead?.interest_tag || 'עדיין לא ידוע';
  const highlights = chatRows.filter((m) => m.role === 'user').map((m) => String(m.content ?? m.message ?? '').trim()).filter(Boolean).slice(-3);

  const rows: { icon: LucideIcon; label: string; value: string; tone?: string }[] = [
    { icon: Signpost, label: 'מקור', value: sourceOf(lead) },
    { icon: Bot, label: 'ריטה', value: ritaHandled ? 'טיפלה בלקוח' : 'עוד לא טיפלה', tone: ritaHandled ? 'text-success' : 'text-muted-foreground' },
    { icon: CircleDot, label: 'סטטוס פנייה', value: STATUS[status] ?? (status || 'חדש') },
    { icon: PhoneCall, label: female ? 'חזרה ללקוחה' : 'חזרה ללקוח', value: followUp ? 'נדרשת' : 'לא נדרשת כרגע', tone: followUp ? 'text-destructive' : 'text-muted-foreground' },
    { icon: Search, label: female ? 'מחפשת' : 'מחפש', value: looking },
  ];

  return (
    <details dir="rtl" className="group relative mb-3 py-1" aria-label="תמונת מצב של הלקוח">
      <summary className="absolute left-4 top-1.5 flex h-8 w-8 cursor-pointer list-none items-center justify-center [&::-webkit-details-marker]:hidden" aria-label="הרחבת תמונת מצב">
        <ChevronDown className="h-4 w-4 transition-transform group-open:rotate-180" />
      </summary>
      <div className="mt-2 flex items-center justify-between pt-[15px] group-not-open:hidden"><h3 className="text-sm font-semibold">תמונת מצב</h3><span className="text-xs text-muted-foreground">{closed ? 'סגור' : 'פתוח'}</span></div>
      <dl className="mt-3 grid grid-cols-1 gap-1.5 group-not-open:hidden sm:grid-cols-2">
        {rows.map(({ icon: Icon, label, value, tone }) => (
          <div key={label} className="flex min-w-0 items-center gap-2 text-sm">
            <Icon className="h-4 w-4 shrink-0 text-muted-foreground" strokeWidth={1.75} aria-hidden />
            <dt className="shrink-0 text-muted-foreground">{label}:</dt>
            <dd className={`min-w-0 truncate font-medium ${tone ?? ''}`}>{value}</dd>
          </div>
        ))}
      </dl>
      {lead?.id && lead?.preferences?.lead_kind === 'buyer' && <div className="group-not-open:hidden"><BuyerMatchingSummaryLink leadId={lead.id} /></div>}
      <div className="mt-2 border-t border-border pt-2 group-not-open:hidden">
        <p className="mb-1 flex items-center gap-1.5 text-xs font-semibold text-muted-foreground"><MessageSquareText className="h-3.5 w-3.5" strokeWidth={1.75} />עיקרי השיחה</p>
        {highlights.length ? (
          <ul className="space-y-1 text-sm">{highlights.map((h, i) => <li key={i} className="line-clamp-2">“{h}”</li>)}</ul>
        ) : <p className="text-sm text-muted-foreground">אין עדיין שיחה עם הלקוח</p>}
      </div>
    </details>
  );
}
