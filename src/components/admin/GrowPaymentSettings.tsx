import { useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Switch } from '@/components/ui/switch';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Badge } from '@/components/ui/badge';
import { AlertTriangle, BookOpen, ChevronDown, Copy, FlaskConical, Loader2, PlugZap, Save } from 'lucide-react';
import { GrowPathDiagnostics } from './GrowPathDiagnostics';
import makeGuide from '../../../docs/grow-make.md?raw';
import { toast } from 'sonner';

const defaults = { environment: 'sandbox', sending_mode: 'none', subscription_title: '', duration_days: '', benefits: '', enabled: false, make_webhook_url_sandbox: '', make_webhook_url_live: '' };
const MAKE_URL = /^https:\/\/hook\.([a-z0-9-]+\.)?(make\.com|integromat\.com)\/\S+$/;
const TEST_REASONS: Record<string, string> = {
  make_not_configured: 'לא הוגדרה כתובת Webhook של Make לסביבה זו. יש לשמור כתובת ולנסות שוב.',
  make_timeout: 'Make לא ענה בתוך 15 שניות. יש לוודא שהתרחיש פעיל (ON).',
  make_network: 'שגיאת רשת בפנייה ל־Make. יש לבדוק שהכתובת נכונה.',
  make_response_must_be_json: 'Make ענה, אבל לא בפורמט JSON. יש להוסיף מודול Webhook response עם גוף JSON.',
  make_no_webhook_response: 'Make קיבל את הבקשה אך לא החזיר תשובה. יש להוסיף מודול Webhook response לתרחיש.',
  make_not_connected: 'Make ענה, אבל לא אישר חיבור. התשובה צריכה לכלול "connected": true.',
  make_environment_mismatch: 'Make ענה עבור סביבה אחרת מזו שנבחרה.',
  make_http_404: 'הכתובת לא נמצאה ב־Make (404). ייתכן שה־Webhook נמחק.',
  make_http_410: 'ה־Webhook ב־Make כבוי או נמחק (410).',
  make_http_401: 'Make דחה את הבקשה (401). יש לבדוק את מפתח ה־API.',
};
export function GrowPaymentSettings({ collapsible = false }: { collapsible?: boolean }) {
  const [open, setOpen] = useState(!collapsible);
  const [guide, setGuide] = useState(false);
  const qc = useQueryClient();
  const [form, setForm] = useState(defaults);
  const [busy, setBusy] = useState<'save'|'test'|null>(null);
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null);
  const settings = useQuery({ queryKey: ['grow-admin-settings'], queryFn: async () => {
    const { data, error } = await supabase.from('grow_payment_settings').select('*').eq('id', true).maybeSingle();
    if (error) throw error;
    return data;
  }});
  const status = useQuery({ queryKey: ['grow-admin-connection', settings.data?.environment], queryFn: async () => {
    const { data, error } = await supabase.functions.invoke('grow-payments', { body: { action: 'status' } });
    if (error) throw error;
    return data as { configured: boolean; notify_ready?: boolean; environment: string; terms_ready: boolean };
  }});
  useEffect(() => { const d = settings.data; if (d) setForm({ environment: d.environment, sending_mode: d.sending_mode, subscription_title: d.subscription_title ?? '', benefits: d.benefits ?? '', enabled: d.enabled, duration_days: String(d.duration_days ?? ''), make_webhook_url_sandbox: d.make_webhook_url_sandbox ?? '', make_webhook_url_live: d.make_webhook_url_live ?? '' }); }, [settings.data]);
  const urlKey = form.environment === 'live' ? 'make_webhook_url_live' : 'make_webhook_url_sandbox';
  const urlValue = form[urlKey].trim();
  const urlInvalid = !!urlValue && !MAKE_URL.test(urlValue);
  const dirty = !!settings.data && (settings.data.environment !== form.environment || (settings.data[urlKey] ?? '') !== urlValue);
  const set = (key: keyof typeof defaults, value: string | boolean) => setForm(f => ({ ...f, [key]: value }));
  async function save() {
    const duration = form.duration_days ? Number(form.duration_days) : null;
    if (form.make_webhook_url_sandbox.trim() && !MAKE_URL.test(form.make_webhook_url_sandbox.trim())) { toast.error('כתובת Webhook לבדיקות אינה תקינה. נדרשת כתובת https://hook...make.com'); return; }
    if (form.make_webhook_url_live.trim() && !MAKE_URL.test(form.make_webhook_url_live.trim())) { toast.error('כתובת Webhook לסביבה החיה אינה תקינה. נדרשת כתובת https://hook...make.com'); return; }
    if (duration !== null && (!Number.isInteger(duration) || duration < 1 || duration > 3650)) { toast.error('יש להזין תקופה תקינה בימים'); return; }
    setBusy('save');
    try {
      const { data: auth } = await supabase.auth.getUser();
      if (!auth.user) throw new Error('יש להתחבר מחדש');
      const { error } = await supabase.from('grow_payment_settings').upsert({ id: true, ...form, make_webhook_url_sandbox: form.make_webhook_url_sandbox.trim() || null, make_webhook_url_live: form.make_webhook_url_live.trim() || null, duration_days: duration, updated_by: auth.user.id, updated_at: new Date().toISOString() });
      if (error) throw error;
      await qc.invalidateQueries({ queryKey: ['grow-admin-settings'] });
      await qc.invalidateQueries({ queryKey: ['grow-admin-connection'] });
      toast.success('הגדרות התשלום נשמרו');
    } catch { toast.error('שמירת ההגדרות נכשלה'); } finally { setBusy(null); }
  }
  async function test() {
    if (dirty) { toast.error('יש לשמור את ההגדרות לפני בדיקת החיבור'); return; }
    setBusy('test'); setResult(null);
    try {
      const { data, error } = await supabase.functions.invoke('grow-payments', { body: { action: 'test' } });
      if (error || !data) throw new Error();
      const env = data.environment === 'live' ? 'חי' : 'בדיקות';
      setResult(data.connected
        ? { ok: true, text: `Make החזיר תשובה תקינה בסביבת ${env}${data.ms ? ` (${(data.ms / 1000).toFixed(1)} שניות)` : ''}${data.response_status ? ` · סטטוס: ${data.response_status}` : ''}.` }
        : { ok: false, text: TEST_REASONS[data.reason] ?? (String(data.reason ?? '').startsWith('make_http_') ? `Make החזיר שגיאה (קוד ${String(data.reason).slice(10)}).` : 'לא ניתן לאמת את החיבור ל־Make.') });
    } catch { setResult({ ok: false, text: 'הבדיקה לא הושלמה. נסו שוב בעוד רגע.' }); } finally { setBusy(null); }
  }
  async function copyUrl() {
    try { await navigator.clipboard.writeText(urlValue); toast.success('הכתובת הועתקה'); } catch { toast.error('לא ניתן להעתיק'); }
  }
  if (settings.isLoading) return <Loader2 className="h-5 w-5 animate-spin" aria-label="טוען הגדרות" />;
  if (settings.error) return <p role="alert" className="text-destructive">לא ניתן לטעון את הגדרות התשלום</p>;
  return <section className={collapsible ? "rounded-lg border bg-card p-4 space-y-5" : "mx-auto max-w-3xl space-y-6"} dir="rtl">
    <div className="flex flex-wrap items-center justify-between gap-3"><button type="button" className="flex items-center gap-2 text-start" onClick={() => setOpen(o => !o)} aria-expanded={open}><h2 className={collapsible ? "text-base font-semibold" : "text-xl font-semibold"}>הגדרות תשלום · Grow דרך Make</h2>{collapsible && <ChevronDown className={`h-4 w-4 transition-transform ${open ? "rotate-180" : ""}`} />}</button><Badge variant={status.data?.configured ? 'secondary' : 'outline'}>{status.data?.configured ? 'Make מחובר' : status.error ? 'מצב החיבור אינו זמין' : 'Make טרם חובר'}</Badge></div>
    {open && <>
    <div className="space-y-2">
      <Label>סביבה</Label>
      <div role="radiogroup" aria-label="סביבת Grow" className="grid grid-cols-2 gap-2">
        {([['sandbox', 'Grow Sandbox', 'בדיקות, ללא חיוב אמיתי'], ['live', 'Grow Live', 'חיובים אמיתיים']] as const).map(([v, t, d]) => <button key={v} type="button" role="radio" aria-checked={form.environment === v} onClick={() => { set('environment', v); setResult(null); }} className={`rounded-lg border p-3 text-start transition-colors ${form.environment === v ? (v === 'live' ? 'border-red-500 bg-red-50' : 'border-amber-400 bg-amber-50') : 'border-border bg-background'}`}><span className="block font-semibold">{t}</span><span className="block text-xs text-muted-foreground">{d}</span></button>)}
      </div>
      {form.environment === 'live'
        ? <p role="alert" className="flex items-start gap-2 rounded-md border border-red-300 bg-red-50 p-3 text-sm text-red-800"><AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />סביבה חיה: כל תשלום יחייב כרטיס אמיתי ויזכה קרדיטים אמיתיים.</p>
        : <p className="flex items-start gap-2 rounded-md border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900"><FlaskConical className="mt-0.5 h-4 w-4 shrink-0" />סביבת בדיקות: תשלומים אינם אמיתיים והארנק לא מזוכה.</p>}
    </div>
    <div className="space-y-2">
      <Label htmlFor="grow-make-url">כתובת Make Webhook · {form.environment === 'live' ? 'חי' : 'בדיקות'}</Label>
      <div className="flex gap-2">
        <Input id="grow-make-url" dir="ltr" type="url" placeholder="https://hook.eu1.make.com/..." value={form[urlKey]} onChange={e => { set(urlKey, e.target.value); setResult(null); }} aria-invalid={urlInvalid} className={urlInvalid ? 'border-destructive' : ''} />
        <Button type="button" variant="outline" size="icon" aria-label="העתקת הכתובת" disabled={!urlValue} onClick={copyUrl}><Copy className="h-4 w-4" /></Button>
      </div>
      {urlInvalid && <p className="text-sm text-destructive">נדרשת כתובת https תקינה של Make, לדוגמה https://hook.eu1.make.com/…</p>}
      <p className="text-sm text-muted-foreground">החיבור לחשבון Grow, האימות וקוד ה־OTP מתבצעים בתוך Make בלבד, לא בדפדפן של טוראף. כאן נשמרת רק הכתובת שאליה טוראף שולח בקשות תשלום.</p>
      {status.data && status.data.notify_ready === false && <p className="text-sm text-amber-800">חסר סוד אימות לאישורי תשלום מ־Make, לכן לא ניתן עדיין לזכות קרדיטים אוטומטית.</p>}
    </div>
    <div className="space-y-2 sm:max-w-xs"><Label>אופן שליחה ברירת מחדל</Label><Select value={form.sending_mode} onValueChange={v => set('sending_mode', v)}><SelectTrigger aria-label="אופן שליחה"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="none">ללא שליחה</SelectItem><SelectItem value="sms">SMS</SelectItem></SelectContent></Select></div>
    <Label className="flex items-center gap-3"><Switch aria-label="הפעלת תשלומים" checked={form.enabled} onCheckedChange={v => set('enabled', v)} />הפעלת תשלומים</Label>
    <div className="flex justify-between gap-3"><Button variant="outline" onClick={test} disabled={!!busy || !urlValue || urlInvalid}>{busy === 'test' ? <Loader2 className="h-4 w-4 animate-spin" /> : <PlugZap className="h-4 w-4" />}בדיקת חיבור</Button><Button onClick={save} disabled={!!busy}>{busy === 'save' ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}שמירה</Button></div>
    <GrowPathDiagnostics />
    {result && <p role="status" className={`rounded-md border p-3 text-sm ${result.ok ? 'border-green-300 bg-green-50 text-green-800' : 'border-red-300 bg-red-50 text-red-800'}`}>{result.text}</p>}
    <Button variant="ghost" size="sm" onClick={() => setGuide(g => !g)}><BookOpen className="h-4 w-4" />{guide ? 'הסתרת מדריך החיבור' : 'מדריך חיבור Make ו־Grow'}</Button>
    {guide && <pre dir="ltr" className="max-h-96 overflow-auto whitespace-pre-wrap rounded-md bg-muted p-3 text-xs">{makeGuide}</pre>}
    </>}
  </section>;
}