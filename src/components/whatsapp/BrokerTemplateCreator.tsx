import { useState } from 'react';
import { useServerFn } from '@tanstack/react-start';
import { useQueryClient } from '@tanstack/react-query';
import { Plus, Send, Loader2, RefreshCw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { useActiveWorkspaceOwnerId } from '@/hooks/useWorkspace';
import { useAuth } from '@/hooks/useAuth';
import { useDemoMode } from '@/hooks/useDemoMode';
import { submitBrokerWhatsAppTemplate } from '@/lib/whatsappTemplateSubmission.functions';
import { toast } from 'sonner';
import { supabase } from '@/integrations/supabase/client';
import { usePersonalLanguage } from '@/i18n/personalLanguage';

export function BrokerTemplateCreator({ initiallyOpen = false, initialBody = '' }: { initiallyOpen?: boolean; initialBody?: string } = {}) {
  const workspace = useActiveWorkspaceOwnerId(); const { user } = useAuth(); const { isDemoMode } = useDemoMode();
  const [open, setOpen] = useState(initiallyOpen); const [body, setBody] = useState(initialBody); const [busy, setBusy] = useState(false); const [submitted, setSubmitted] = useState(false);
  const { text } = usePersonalLanguage();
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
    {open && <>
      <Textarea aria-label="תוכן תבנית חדשה" value={body} onChange={event => { setBody(event.target.value); setSubmitted(false); }} maxLength={1024} className="min-h-40 wa-message-content" placeholder="כתבו הודעה חדשה בלשון זכר" />
      {submitted ? <p role="status" className="text-success">שתי הגרסאות נשלחו לאישור Meta. התבניות יהיו זמינות רק לאחר אישור בפועל.</p> : <div className="flex justify-end"><Button type="button" variant="outline" disabled={busy || body.trim().length < 30} onClick={async () => { setBusy(true); try { await submit({ data: { workspace, body } }); setSubmitted(true); await client.invalidateQueries({queryKey:['meta-wa-templates',workspace]}); } catch (error) { toast.error(error instanceof Error ? error.message : 'שליחת הבקשה נכשלה'); } finally { setBusy(false); } }}>{busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}אישור של Meta</Button></div>}
      <p className="text-xs text-muted-foreground">(אפשר לכתוב בלשון זכר. ריטה תתאים ותשמור אוטומטית גם גרסת זכר וגם גרסת נקבה, ללא בחירת מגדר ידנית.)</p>
      <p className="text-sm text-muted-foreground">{text({ male: 'אישור Meta עשוי להימשך עד 24 שעות. תוכל לשלוח את התבנית רק לאחר שתתקבל גרסת הזכר וגרסת הנקבה ותאושרנה.', female: 'אישור Meta עשוי להימשך עד 24 שעות. תוכלי לשלוח את התבנית רק לאחר שתתקבל גרסת הזכר וגרסת הנקבה ותאושרנה.', neutral: 'אישור Meta עשוי להימשך עד 24 שעות. תוכל לשלוח את התבנית רק לאחר שתתקבל גרסת הזכר וגרסת הנקבה ותאושרנה.' })}</p>

    </>}
  </div>;
}
