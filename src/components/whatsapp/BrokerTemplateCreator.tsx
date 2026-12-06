import { useState } from 'react';
import { useServerFn } from '@tanstack/react-start';
import { useQueryClient } from '@tanstack/react-query';
import { Plus, Send, Loader2, RefreshCw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { useActiveWorkspaceOwnerId } from '@/hooks/useWorkspace';
import { useAuth } from '@/hooks/useAuth';
import { useDemoMode } from '@/hooks/useDemoMode';
import { submitBrokerWhatsAppTemplate } from '@/lib/whatsappTemplateSubmission.functions';
import { toast } from 'sonner';
import { supabase } from '@/integrations/supabase/client';

const starters = [
  { title: 'נכס חדש', body: 'שלום, רציתי לעדכן על נכס חדש שעשוי להתאים לחיפוש שלך. אשמח לשלוח פרטים ותמונות ולתאם ביקור בזמן נוח. אם העדפות החיפוש השתנו, אפשר לעדכן אותי כאן.' },
  { title: 'יום פתוח', body: 'שלום, אנחנו מקיימים יום פתוח בנכס ונשמח להזמין אותך לביקור. אפשר להשיב כאן לקבלת הכתובת והשעות ולתיאום הגעה. אם המועד לא מתאים, נמצא יחד זמן אחר.' },
  { title: 'עדכון מחיר', body: 'שלום, המחיר של נכס שבדקת עודכן. אשמח לשתף בפרטים המעודכנים ולבדוק אם הוא מתאים לצרכים ולתקציב שלך. אפשר להשיב כאן כדי לקבל מידע נוסף או לתאם ביקור.' },
  { title: 'חידוש קשר', body: 'שלום, רציתי לבדוק אם חיפוש הנכס שלך עדיין רלוונטי. אשמח לשמוע מה חשוב לך כיום ולהציע נכסים מתאימים. אם כבר נמצא נכס, אפשר לעדכן אותי כדי שאפסיק לשלוח הצעות.' },
  { title: 'לאחר ביקור', body: 'שלום, תודה על הביקור בנכס. אשמח לשמוע איך התרשמת ואם יש שאלות נוספות לגבי הנכס או העסקה. אפשר להשיב כאן ואחזור עם הפרטים, או נתאם המשך שיחה בזמן נוח.' },
];
export function BrokerTemplateCreator({ initiallyOpen = false }: { initiallyOpen?: boolean } = {}) {
  const workspace = useActiveWorkspaceOwnerId(); const { user } = useAuth(); const { isDemoMode } = useDemoMode();
  const [open, setOpen] = useState(initiallyOpen); const [body, setBody] = useState(''); const [busy, setBusy] = useState(false); const [submitted, setSubmitted] = useState(false);
  const submit = useServerFn(submitBrokerWhatsAppTemplate); const client = useQueryClient();
  async function refreshApproval() {
    setBusy(true);
    try {
      const { data, error } = await supabase.functions.invoke('meta-wa-templates', { body: {} });
      if (error || !data?.success) throw new Error(data?.error || 'בדיקת אישור Meta נכשלה');
      await client.invalidateQueries({ queryKey: ['meta-wa-templates', workspace] });
      toast.success('מצב התבניות עודכן מ-Meta');
    } catch (error) { toast.error(error instanceof Error ? error.message : 'בדיקת האישור נכשלה'); }
    finally { setBusy(false); }
  }
  if (!user || !workspace || workspace !== user.id || isDemoMode) return null;
  return <div className="space-y-3">
    {!initiallyOpen && <Button type="button" variant="outline" className="w-full" aria-expanded={open} onClick={() => setOpen(value => !value)}><Plus className="h-4 w-4" />תבנית חדשה</Button>}
    {submitted && <Button type="button" variant="outline" disabled={busy} onClick={() => void refreshApproval()}><RefreshCw className="h-4 w-4" />בדיקת אישור Meta</Button>}
    {open && <><Select onValueChange={value => { setBody(starters[Number(value)]?.body ?? ''); setSubmitted(false); }}><SelectTrigger><SelectValue placeholder="תבניות התחלה למתווכים" /></SelectTrigger><SelectContent dir="rtl">{starters.map((item, index) => <SelectItem key={item.title} value={String(index)}>{item.title}</SelectItem>)}</SelectContent></Select><Textarea aria-label="תוכן תבנית חדשה" value={body} onChange={event => { setBody(event.target.value); setSubmitted(false); }} maxLength={1024} className="min-h-40 text-base" /><p className="text-sm text-muted-foreground">התבנית תישלח לאישור Meta, שעשוי להימשך עד 24 שעות או יותר. אפשר לשלוח רק לאחר אישור.</p>{submitted ? <p role="status" className="text-success">הבקשה התקבלה ב-Meta. התבנית תופיע לבחירה לאחר אישורה.</p> : <Button type="button" variant="outline" disabled={busy || body.trim().length < 30} onClick={async () => { setBusy(true); try { await submit({ data: { workspace, body } }); setSubmitted(true); await client.invalidateQueries({queryKey:['meta-wa-templates',workspace]}); } catch (error) { toast.error(error instanceof Error ? error.message : 'שליחת הבקשה נכשלה'); } finally { setBusy(false); } }}>{busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}בקשת אישור מ-Meta</Button>}</>}
  </div>;
}