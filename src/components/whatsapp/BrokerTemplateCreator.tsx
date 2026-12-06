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
import { usePersonalLanguage } from '@/i18n/personalLanguage';
import { WHATSAPP_INITIAL_TEMPLATES, initialTemplateBody } from '@/lib/whatsappInitialTemplates';

export function BrokerTemplateCreator({ initiallyOpen = false, initialBody = '' }: { initiallyOpen?: boolean; initialBody?: string } = {}) {
  const workspace = useActiveWorkspaceOwnerId(); const { user } = useAuth(); const { isDemoMode } = useDemoMode();
  const [open, setOpen] = useState(initiallyOpen); const [body, setBody] = useState(initialBody); const [busy, setBusy] = useState(false); const [submitted, setSubmitted] = useState(false);
  const { gender, text } = usePersonalLanguage();
  const [recipientGender, setRecipientGender] = useState<'male' | 'female'>('male');
  const [starter, setStarter] = useState('');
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
    {open && <><Select value={starter || undefined} onValueChange={value => { setStarter(value); setBody(initialTemplateBody(value, gender, recipientGender)); setSubmitted(false); }}><SelectTrigger><SelectValue placeholder="תבניות התחלה למתווכים" /></SelectTrigger><SelectContent dir="rtl">{WHATSAPP_INITIAL_TEMPLATES.map(item => <SelectItem key={item.key} value={item.key}>{item.title}</SelectItem>)}</SelectContent></Select>
      <Select value={recipientGender} onValueChange={value => { const next = value === 'female' ? 'female' : 'male'; setRecipientGender(next); if (starter) setBody(initialTemplateBody(starter, gender, next)); setSubmitted(false); }}><SelectTrigger aria-label="לשון הפנייה לנמען"><SelectValue /></SelectTrigger><SelectContent dir="rtl"><SelectItem value="male">פנייה לגבר</SelectItem><SelectItem value="female">פנייה לאישה</SelectItem></SelectContent></Select>
      <Textarea aria-label="תוכן תבנית חדשה" value={body} onChange={event => { setStarter(''); setBody(event.target.value); setSubmitted(false); }} maxLength={1024} className="min-h-40 text-base" /><p className="text-sm text-muted-foreground">{text({ male: 'לאחר שתשלח את הבקשה, אישור Meta עשוי להימשך עד 24 שעות או יותר. תוכל לשלוח את התבנית רק לאחר אישור.', female: 'לאחר שתשלחי את הבקשה, אישור Meta עשוי להימשך עד 24 שעות או יותר. תוכלי לשלוח את התבנית רק לאחר אישור.', neutral: 'לאחר שתשלח את הבקשה, אישור Meta עשוי להימשך עד 24 שעות או יותר. תוכל לשלוח את התבנית רק לאחר אישור.' })}</p>{submitted ? <p role="status" className="text-success">{text({ male: 'הבקשה התקבלה ב-Meta. תוכל לבחור בתבנית לאחר אישורה.', female: 'הבקשה התקבלה ב-Meta. תוכלי לבחור בתבנית לאחר אישורה.', neutral: 'הבקשה התקבלה ב-Meta. תוכל לבחור בתבנית לאחר אישורה.' })}</p> : <Button type="button" variant="outline" disabled={busy || body.trim().length < 30} onClick={async () => { setBusy(true); try { await submit({ data: { workspace, body } }); setSubmitted(true); await client.invalidateQueries({queryKey:['meta-wa-templates',workspace]}); } catch (error) { toast.error(error instanceof Error ? error.message : 'שליחת הבקשה נכשלה'); } finally { setBusy(false); } }}>{busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}בקשת אישור מ-Meta</Button>}</>}
  </div>;
}