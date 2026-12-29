import { Fragment, type ReactNode } from 'react';
import { formatPhoneDisplay } from '@/lib/formatPhone';

// A WhatsApp link or an Israeli phone number (972… or 05…, with or without separators).
const TOKEN = /(https?:\/\/wa\.me\/\d+[^\s]*|(?:\+?972|0)5\d[\s-]?\d{3}[\s-]?\d{4}|(?:\+?972|0)5\d{8})/g;

const localDigits = (raw: string) => { const d = raw.replace(/\D/g, ''); return d.startsWith('972') ? `0${d.slice(3)}` : d; };
const intlDigits = (raw: string) => { const d = raw.replace(/\D/g, ''); return d.startsWith('0') ? `972${d.slice(1)}` : d; };

/** The first phone number written in a text, in local form (05x…), or null. */
export function firstPhoneIn(text: string | null | undefined): string | null {
  const m = String(text ?? '').match(TOKEN);
  return m ? localDigits(m[0].startsWith('http') ? m[0].split('wa.me/')[1]! : m[0]) : null;
}

/** Task text where every phone number reads 05x-xxxxxxx and dials on tap, and every WhatsApp link opens the chat. */
export function TaskRichText({ text }: { text: string }) {
  const parts: ReactNode[] = [];
  let last = 0;
  for (const m of text.matchAll(TOKEN)) {
    const at = m.index ?? 0;
    if (at > last) parts.push(text.slice(last, at));
    const token = m[0];
    if (token.startsWith('http')) {
      const num = token.split('wa.me/')[1]!.replace(/\D.*$/, '');
      parts.push(<a key={at} href={`https://wa.me/${intlDigits(num)}`} target="_blank" rel="noopener noreferrer" onClick={(e) => e.stopPropagation()} className="font-medium text-[hsl(var(--social-whatsapp))] underline-offset-2 hover:underline" dir="ltr">פתיחת צ׳אט {formatPhoneDisplay(localDigits(num))}</a>);
    } else {
      parts.push(<a key={at} href={`tel:${localDigits(token)}`} onClick={(e) => e.stopPropagation()} className="font-medium text-primary underline-offset-2 hover:underline" dir="ltr">{formatPhoneDisplay(localDigits(token))}</a>);
    }
    last = at + token.length;
  }
  if (last < text.length) parts.push(text.slice(last));
  return <>{parts.map((p, i) => <Fragment key={i}>{p}</Fragment>)}</>;
}
