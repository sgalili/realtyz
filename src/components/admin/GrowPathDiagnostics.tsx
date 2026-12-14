import { useState } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { CheckCircle2, ExternalLink, Loader2, Route, XCircle } from 'lucide-react';

type Step = { step: string; ok: boolean; detail: string };
type Report = { environment: 'sandbox' | 'live'; active: boolean; steps: Step[] };

const STEP_LABEL: Record<string, string> = {
  webhook: 'כתובת Webhook של Make',
  notify_secret: 'סוד אימות לאישורי תשלום',
  test: 'Make מחובר ל־Grow',
  capabilities: 'אמצעי תשלום מ־Grow',
  create: 'יצירת דף תשלום',
};

/** Hebrew explanation of a failed step, with what to fix. */
function failureText(step: Step) {
  const d = step.detail;
  if (d === 'make_not_configured') return 'לא נשמרה כתובת Webhook לסביבה הזו.';
  if (d.startsWith('missing_')) return 'חסר הסוד GROW_MAKE_NOTIFY_SECRET ב־Supabase Secrets, ולכן תשלום לא יאושר אוטומטית.';
  if (d === 'make_timeout') return 'Make לא ענה בזמן. יש לוודא שהתרחיש פעיל (ON).';
  if (d === 'make_no_webhook_response') return 'Make קיבל את הבקשה אך לא החזיר תשובה. חסר מודול Webhook response בנתיב הזה.';
  if (d === 'make_response_must_be_json') return 'Make החזיר תשובה שאינה JSON.';
  if (d.startsWith('make_http_')) return `Make החזיר שגיאה (קוד ${d.slice(10)}).`;
  if (d.startsWith('make_environment_mismatch')) return 'Make ענה עבור הסביבה השנייה. ייתכן שהחיבור ל־Grow בתרחיש הזה שייך לסביבה האחרת.';
  if (d === 'make_not_connected') return 'Make ענה, אבל בלי "connected": true.';
  if (d.startsWith('no_methods')) return `לא התקבלה רשימת אמצעי תשלום תקינה. התקבל: ${d.slice(11)}`;
  if (d.startsWith('invalid_payment_url')) return `Make לא החזיר כתובת דף תשלום של Grow. התקבל: ${d.slice(20)}`;
  if (d === 'order_creation_failed') return 'לא ניתן ליצור הזמנת בדיקה במסד הנתונים.';
  return 'שגיאת רשת בפנייה ל־Make.';
}

export function GrowPathDiagnostics() {
  const [busy, setBusy] = useState(false);
  const [reports, setReports] = useState<Report[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [paid, setPaid] = useState<string | null>(null);
  async function run() {
    setBusy(true); setError(null); setPaid(null); setReports([]);
    try {
      const results: Report[] = [];
      for (const environment of ['sandbox', 'live'] as const) {
        const { data, error: invokeError } = await supabase.functions.invoke('grow-payments', { body: { action: 'diagnose', environment } });
        if (invokeError || !data?.steps) throw new Error();
        results.push(data as Report);
        setReports([...results]);
      }
    } catch { setError('הבדיקה לא הושלמה. ייתכן שהפונקציה בשרת עוד לא עודכנה.'); }
    finally { setBusy(false); }
  }
  async function checkPaid(orderId: string) {
    const { data } = await supabase.functions.invoke('grow-payments', { body: { action: 'diagnose_order', order_id: orderId } });
    setPaid(data?.paid ? 'התשלום התקבל ואושר: Grow שלח אישור, Make אימת מול Grow, וההזמנה סומנה כשולמה. המסלול המלא עובד.' : `התשלום עוד לא אושר (מצב: ${data?.status ?? 'לא ידוע'}). אם כבר שילמת, האישור מ־Grow דרך Make לא הגיע או נכשל באימות.`);
  }
  return <div className="space-y-3 rounded-md border p-3">
    <div className="flex items-center justify-between gap-2">
      <p className="text-sm font-semibold">בדיקת מסלול מלא, בדיקות וחי</p>
      <Button type="button" variant="outline" size="sm" disabled={busy} onClick={run}>{busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Route className="h-4 w-4" />}הרצת בדיקה</Button>
    </div>
    <p className="text-xs text-muted-foreground">בסביבת בדיקות נוצר דף תשלום של ₪1 לתשלום בכרטיס בדיקה. בסביבה החיה לא נוצר דף תשלום ואין חיוב.</p>
    {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    {reports.map(report => {
      const order = report.steps.find(step => step.step === 'order')?.detail;
      const url = report.steps.find(step => step.step === 'payment_url')?.detail;
      return <section key={report.environment} aria-label={report.environment === 'live' ? 'סביבה חיה' : 'סביבת בדיקות'} className="space-y-1.5">
        <h4 className="text-sm font-semibold">{report.environment === 'live' ? 'סביבה חיה' : 'סביבת בדיקות'}{report.active && <span className="ms-2 text-xs font-normal text-muted-foreground">(הסביבה הפעילה)</span>}</h4>
        <ul className="space-y-1">
          {report.steps.filter(step => STEP_LABEL[step.step]).map(step => <li key={step.step} className="flex items-start gap-2 text-sm">
            {step.ok ? <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-success" /> : <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-destructive" />}
            <span><span className="font-medium">{STEP_LABEL[step.step]}</span>{step.ok ? step.detail === 'skipped_live' ? ': לא נבדק בסביבה החיה כדי לא ליצור דף חיוב' : '' : `: ${failureText(step)}`}</span>
          </li>)}
        </ul>
        {url && order && <div className="flex flex-wrap gap-2 pt-1">
          <Button asChild size="sm" variant="success"><a href={url} target="_blank" rel="noopener noreferrer"><ExternalLink className="h-4 w-4" />תשלום ₪1 בכרטיס בדיקה</a></Button>
          <Button type="button" size="sm" variant="outline" onClick={() => void checkPaid(order)}>בדיקה אם התשלום אושר</Button>
        </div>}
      </section>;
    })}
    {paid && <p role="status" className="rounded-md border p-2 text-sm">{paid}</p>}
  </div>;
}
