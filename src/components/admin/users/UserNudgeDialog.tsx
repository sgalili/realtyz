import { useEffect, useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { toast } from 'sonner';
import { supabase } from '@/integrations/supabase/client';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { IdentityAvatar } from '@/components/campaigns/IdentityAvatar';
import { WhatsAppIcon } from '@/components/properties/WhatsAppIcon';
import { sendViaOfficialWaba, waMeLink, cleanIntlPhone } from '@/lib/officialWa';

export type NudgeStatus = 'new' | 'active' | 'dormant' | 'stuck';
export type NudgeAccount = { id: string; full_name: string | null; phone: string | null; gender?: string | null };
type Channel = 'official' | 'personal';
type Who = 'rita' | 'self';
type Template = { name: string; language: string; body_text: string; variable_count: number; has_header_variable: boolean };

const firstName = (name: string | null | undefined) => (name ?? '').trim().split(/\s+/)[0] ?? '';

/** A ready message per stage, by the user's gender, first name only, in Rita's voice or the Super Admin's. */
export function nudgeText(status: NudgeStatus, account: NudgeAccount, who: Who, adminFirst: string, credits: number) {
  const f = account.gender === 'female';
  const g = (m: string, w: string) => (f ? w : m);
  const hi = `היי ${firstName(account.full_name)}`.trim();
  if (who === 'rita') {
    const me = 'כאן ריטה, הסוכנת הדיגיטלית של TORAFF';
    if (status === 'stuck') return `${hi}, ${me} 👋\nראיתי שנרשמת ועוד לא התחלנו. ${g('רוצה', 'רוצה')} שאעלה בשבילך את הנכסים הראשונים? זה לוקח דקה, רק לכתוב לי "תעלי את הנכסים שלי".`;
    if (status === 'dormant') return `${hi}, ${me} 👋\nמזמן לא דיברנו.${credits > 0 ? ` יש לך ${Math.round(credits)} קרדיטים בארנק שמחכים לך.` : ''} אני מוכנה להמשיך מאיפה שעצרנו, רק לכתוב לי.`;
    if (status === 'new') return `${hi}, ${g('ברוך הבא', 'ברוכה הבאה')} ל TORAFF! ${me}.\nהכי מהיר להתחיל: לכתוב לי "תעלי את הנכסים שלי".`;
    return `${hi}, ${me} 💪\nרואה ש${g('אתה עובד', 'את עובדת')} יפה במערכת. יש משהו שאוכל לעשות בשבילך היום?`;
  }
  const me = adminFirst ? `כאן ${adminFirst} מצוות TORAFF` : 'כאן צוות TORAFF';
  if (status === 'stuck') return `${hi}, ${me} 👋\nראיתי שנרשמת ועוד לא התחלת. רוצה שריטה תעלה בשבילך את הנכסים הראשונים? זה לוקח דקה, רק לכתוב לה "תעלי את הנכסים שלי".`;
  if (status === 'dormant') return `${hi}, ${me} 👋\nמזמן לא ראינו אותך במערכת.${credits > 0 ? ` יש לך ${Math.round(credits)} קרדיטים בארנק שמחכים לך.` : ''} ריטה מוכנה להמשיך מאיפה שעצרת, רק לכתוב לה.`;
  if (status === 'new') return `${hi}, ${g('ברוך הבא', 'ברוכה הבאה')} ל TORAFF! ${me}, ואני כאן לכל שאלה.\nהכי מהיר להתחיל: לכתוב לריטה "תעלי את הנכסים שלי".`;
  return `${hi}, ${me} 💪\nרואים ש${g('אתה עובד', 'את עובדת')} יפה במערכת. יש משהו שנוכל לשפר בשבילך?`;
}

/**
 * WhatsApp to a platform user from the Super Admin: by default from my personal WhatsApp in my name; the official number in Rita's name is the alternative.
 * Within 24 hours of the user's last message to Rita a free message goes out; otherwise only an approved template.
 */
export function UserNudgeDialog({ target, adminFirst, onClose, onSent }: {
  target: { account: NudgeAccount; status: NudgeStatus; credits: number } | null;
  adminFirst: string;
  onClose: () => void;
  onSent: (account: NudgeAccount, text: string, via: string) => void;
}) {
  const [channel, setChannel] = useState<Channel>('personal');
  const [identity, setIdentity] = useState<Who>('self');
  const who: Who = channel === 'official' ? 'rita' : identity;
  const [text, setText] = useState('');
  const [templateName, setTemplateName] = useState('');
  const [confirming, setConfirming] = useState(false);
  const [sending, setSending] = useState(false);
  const account = target?.account ?? null;
  const name = firstName(account?.full_name) || 'המשתמש';
  const phone = cleanIntlPhone(account?.phone);

  useEffect(() => { if (target) { setChannel('personal'); setIdentity('self'); setConfirming(false); } }, [target]);
  useEffect(() => { if (target) setText(nudgeText(target.status, target.account, who, adminFirst, target.credits)); }, [target, who, adminFirst]);

  // The user's last message to Rita on WhatsApp opens the 24 hour window for a free message.
  const windowOpen = useQuery({ queryKey: ['admin-user-wa-window', account?.id], enabled: !!account, staleTime: 60000, queryFn: async () => {
    const since = new Date(Date.now() - 86400000).toISOString();
    const { data: sessions } = await supabase.from('rita_live_sessions').select('id').eq('user_id', account!.id).eq('channel', 'whatsapp');
    const ids = (sessions ?? []).map(s => (s as { id: string }).id);
    if (!ids.length) return false;
    const { data } = await supabase.from('rita_live_messages').select('created_at').in('session_id', ids).eq('role', 'user').gte('created_at', since).limit(1);
    return !!data?.length;
  } });
  const templates = useQuery({ queryKey: ['admin-official-wa-templates'], enabled: !!account && channel === 'official' && windowOpen.data === false, staleTime: 300000, queryFn: async () => {
    const { data, error } = await supabase.from('wa_message_templates').select('name,language,body_text,variable_count,has_header_variable,status').in('status', ['APPROVED', 'approved']);
    if (error) throw error;
    return ((data ?? []) as Template[]).filter(t => !t.has_header_variable && t.variable_count <= 1);
  } });
  const template = templates.data?.find(t => t.name === templateName) ?? null;
  useEffect(() => { if (!templateName && templates.data?.length) setTemplateName(templates.data[0].name); }, [templates.data, templateName]);
  const free = channel === 'personal' || windowOpen.data === true;
  const preview = free ? text : template ? template.body_text.replace(/\{\{1\}\}/g, name) : '';
  const blocked = !phone || !preview.trim() || (channel === 'official' && windowOpen.isLoading);

  async function send() {
    if (!account) return;
    setSending(true);
    try {
      if (channel === 'personal') {
        window.open(waMeLink(phone, text.trim()), '_blank', 'noopener,noreferrer');
        onSent(account, text.trim(), who === 'rita' ? 'הוואטסאפ שלי, בשם ריטה' : 'הוואטסאפ שלי');
      } else {
        const sent = await sendViaOfficialWaba({ phone_number: phone, message: preview.trim(), template: free || !template ? null : { name: template.name, language: template.language, components: template.variable_count ? [{ type: 'body', parameters: [{ type: 'text', text: name }] }] : [] } });
        if (!sent.ok) throw new Error(sent.error || 'השליחה מהוואטסאפ הרשמי נכשלה');
        toast.success(`ההודעה נשלחה אל ${name} מהוואטסאפ הרשמי של ריטה`);
        onSent(account, preview.trim(), free ? 'וואטסאפ רשמי של ריטה' : `וואטסאפ רשמי של ריטה, תבנית ${template?.name}`);
      }
      onClose();
    } catch (error) {
      toast.error(error instanceof Error && /[\u0590-\u05FF]/.test(error.message) ? error.message : 'השליחה נכשלה. נסו שוב');
    } finally { setSending(false); setConfirming(false); }
  }

  const tile = (active: boolean) => cn('flex min-h-14 items-center gap-2 rounded-xl border px-2.5 py-2 text-right text-sm font-semibold transition-colors disabled:opacity-50', active ? 'border-2 border-success bg-success/10 text-foreground' : 'border-border bg-card text-muted-foreground hover:bg-muted/50');
  const sendLabel = channel === 'official' ? 'שליחה מהוואטסאפ הרשמי (הודעה אחת)' : 'פתיחה בוואטסאפ שלי (הודעה אחת)';
  const via = useMemo(() => channel === 'official' ? `מהוואטסאפ הרשמי של TORAFF, בשם ריטה, ${free ? 'כהודעה חופשית' : 'בתבנית מאושרת'}` : `מהוואטסאפ שלך, ${who === 'rita' ? 'בשם ריטה' : 'בשמך'}. ההודעה תיפתח ותישלח רק כשתלחץ שליחה שם`, [channel, free, who]);

  return <Dialog open={!!target} onOpenChange={o => { if (!o && !sending) onClose(); }}>
    <DialogContent dir="rtl" className="max-h-[calc(100dvh-2rem)] max-w-md overflow-y-auto text-right">
      <DialogHeader className="text-right"><DialogTitle>הודעת וואטסאפ אל {name}</DialogTitle></DialogHeader>
      <section className="space-y-1.5">
        <h3 className="text-sm font-bold">דרך איזה וואטסאפ לשלוח</h3>
        <div role="radiogroup" aria-label="דרך איזה וואטסאפ לשלוח" className="grid grid-cols-2 gap-2">
          <button type="button" role="radio" aria-checked={channel === 'personal'} className={tile(channel === 'personal')} onClick={() => setChannel('personal')}>
            <IdentityAvatar who="self" className="h-8 w-8 shrink-0 rounded-full object-cover" />
            <span className="min-w-0"><span className="block">הוואטסאפ שלי</span><span className="block truncate text-[11px] font-normal text-muted-foreground">ייפתח בוואטסאפ שלך</span></span>
          </button>
          <button type="button" role="radio" aria-checked={channel === 'official'} className={tile(channel === 'official')} onClick={() => setChannel('official')}>
            <IdentityAvatar who="rita" className="h-8 w-8 shrink-0 rounded-full object-cover" />
            <span className="min-w-0"><span className="block">הוואטסאפ הרשמי של ריטה</span><span className="block truncate text-[11px] font-normal text-muted-foreground">{windowOpen.isLoading ? 'בודקת את חלון השיחה…' : windowOpen.data ? 'שיחה פתוחה, הודעה חופשית' : 'תבנית מאושרת'}</span></span>
          </button>
        </div>
      </section>
      <section className="space-y-1.5">
        <h3 className="text-sm font-bold">בשם מי נשלחת ההודעה</h3>
        <div role="radiogroup" aria-label="בשם מי נשלחת ההודעה" className="grid grid-cols-2 gap-2">
          {(['self', 'rita'] as const).map(w => <button key={w} type="button" role="radio" aria-checked={who === w} disabled={channel === 'official' && w === 'self'} className={tile(who === w)} onClick={() => setIdentity(w)}>
            <IdentityAvatar who={w} className="h-8 w-8 shrink-0 rounded-full object-cover" />{w === 'self' ? 'בשמי' : 'בשם ריטה'}
          </button>)}
        </div>
        {channel === 'official' && <p className="text-xs text-muted-foreground">מהוואטסאפ הרשמי ההודעה יוצאת תמיד בשם ריטה. {windowOpen.data ? `${name} כתב לריטה ב־24 השעות האחרונות, לכן תישלח הודעה חופשית.` : `אין הודעה מ${name} לריטה ב־24 השעות האחרונות, לכן אפשר לשלוח רק תבנית מאושרת.`}</p>}
      </section>
      <section className="space-y-1.5">
        <h3 className="text-sm font-bold">ההודעה</h3>
        {free ? <Textarea rows={6} value={text} onChange={e => setText(e.target.value)} aria-label="תוכן ההודעה" />
          : templates.isLoading ? <p role="status" className="text-sm">טוענת תבניות…</p>
          : templates.data?.length ? <>
            <Select value={templateName} onValueChange={setTemplateName}>
              <SelectTrigger dir="rtl" aria-label="תבנית מאושרת"><SelectValue placeholder="בחירת תבנית" /></SelectTrigger>
              <SelectContent dir="rtl">{templates.data.map(t => <SelectItem key={t.name} value={t.name}>{t.name}</SelectItem>)}</SelectContent>
            </Select>
            <p className="whitespace-pre-line rounded-lg bg-muted/50 p-2 text-sm">{preview}</p>
          </>
          : <p role="alert" className="text-sm text-destructive">אין תבנית מאושרת מתאימה בוואטסאפ הרשמי. אפשר לשלוח מהוואטסאפ שלך בשם ריטה, או לסנכרן תבניות בהגדרות.</p>}
      </section>
      {confirming && <p className="rounded-lg bg-success/10 p-2 text-sm">ההודעה תישלח אל {name} {via}.</p>}
      <DialogFooter className="flex-row justify-between gap-2 sm:justify-between">
        <Button variant="outline" disabled={sending} onClick={() => confirming ? setConfirming(false) : onClose()}>{confirming ? 'חזרה' : 'ביטול'}</Button>
        <Button className="bg-success text-success-foreground hover:bg-success/90" disabled={blocked || sending} onClick={() => confirming ? void send() : setConfirming(true)}><WhatsAppIcon className="h-4 w-4" />{sending ? 'שולחת…' : confirming ? `אישור: ${sendLabel}` : sendLabel}</Button>
      </DialogFooter>
    </DialogContent>
  </Dialog>;
}
