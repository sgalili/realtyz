/**
 * Public document signing page. No auth — identity is bound to the secret
 * token in the URL. Loads document metadata via the public sign edge fn,
 * shows the PDF in an iframe, captures a drawn signature, and submits.
 */
import { useEffect, useRef, useState } from 'react';
import { FullPageLoading } from '@/components/ui/full-page-loading';
import { useParams } from '@/lib/router-compat';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Card } from '@/components/ui/card';
import { Loader2, CheckCircle2, ShieldCheck, Eraser, ChevronDown, ChevronUp } from 'lucide-react';
import { HandSignature } from '@/components/icons/HandSignature';
import { toast } from 'sonner';
import PdfInlineViewer from '@/components/PdfInlineViewer';

const FN_URL = `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/sign-closing-doc`;
const ANON_KEY = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;

type Doc = {
  id: string;
  title: string;
  status: 'draft' | 'sent' | 'awaiting_signature' | 'viewed' | 'signed' | 'expired' | 'cancelled';
  signer_name: string | null;
  signed_at: string | null;
  pdf_url: string | null;
  property_address?: string | null;
  tour_date?: string | null;
  intro_text?: string | null;
};

/** "יום שני, 14/09/2026, 17:30" from an ISO / datetime-local tour date. */
function formatMeeting(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const d = new Date(raw);
  if (Number.isNaN(d.getTime())) return String(raw);
  const day = d.toLocaleDateString('he-IL', { weekday: 'long', timeZone: 'Asia/Jerusalem' });
  const date = d.toLocaleDateString('he-IL', { day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'Asia/Jerusalem' });
  const time = d.toLocaleTimeString('he-IL', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Jerusalem' });
  return `${day}, ${date}, ${time}`;
}

export default function SignDocument() {
  const { token } = useParams<{ token: string }>();
  const [doc, setDoc] = useState<Doc | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [idNumber, setIdNumber] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [success, setSuccess] = useState(false);
  const [signatureOpen, setSignatureOpen] = useState(false);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const drawingRef = useRef(false);
  const hasInkRef = useRef(false);
  const [hasInk, setHasInk] = useState(false);

  useEffect(() => {
    if (!token) return;
    (async () => {
      try {
        const res = await fetch(`${FN_URL}?token=${encodeURIComponent(token)}`, {
          headers: { apikey: ANON_KEY, Authorization: `Bearer ${ANON_KEY}` },
        });
        const json = await res.json();
        if (!res.ok) throw new Error(json?.error || 'לא ניתן לטעון את המסמך');
        setDoc(json);
        const parts = String(json.signer_name || '').trim().split(/\s+/).filter(Boolean);
        if (parts.length) {
          setFirstName(parts[0]);
          setLastName(parts.slice(1).join(' '));
        }
      } catch (e: any) {
        setError(e?.message || 'לא ניתן לטעון את המסמך');
      } finally {
        setLoading(false);
      }
    })();
  }, [token]);


  function setupCanvas(c: HTMLCanvasElement) {
    const ctx = c.getContext('2d');
    if (!ctx) return;
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, c.width, c.height);
    ctx.lineWidth = 2.5;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = '#0f172a';
  }

  useEffect(() => {
    if (canvasRef.current) setupCanvas(canvasRef.current);
  }, [doc]);

  function pointer(e: React.PointerEvent<HTMLCanvasElement>) {
    const c = canvasRef.current!;
    const r = c.getBoundingClientRect();
    return { x: ((e.clientX - r.left) * c.width) / r.width, y: ((e.clientY - r.top) * c.height) / r.height };
  }

  function startDraw(e: React.PointerEvent<HTMLCanvasElement>) {
    const c = canvasRef.current!;
    c.setPointerCapture(e.pointerId);
    drawingRef.current = true;
    const { x, y } = pointer(e);
    const ctx = c.getContext('2d')!;
    ctx.beginPath();
    ctx.moveTo(x, y);
  }
  function moveDraw(e: React.PointerEvent<HTMLCanvasElement>) {
    if (!drawingRef.current) return;
    const c = canvasRef.current!;
    const { x, y } = pointer(e);
    const ctx = c.getContext('2d')!;
    ctx.lineTo(x, y);
    ctx.stroke();
    hasInkRef.current = true;
    if (!hasInk) setHasInk(true);
  }
  function endDraw() {
    drawingRef.current = false;
  }
  function clearCanvas() {
    const c = canvasRef.current;
    if (c) {
      setupCanvas(c);
      hasInkRef.current = false;
      setHasInk(false);
    }
  }

  const idDigits = idNumber.replace(/\D/g, '');
  const canSubmit =
    !!firstName.trim() && !!lastName.trim() && idDigits.length >= 5 && hasInk;

  async function submit() {
    if (!doc || !canvasRef.current) return;
    if (!firstName.trim()) {
      toast.error('יש להקליד שם פרטי');
      return;
    }
    if (!lastName.trim()) {
      toast.error('יש להקליד שם משפחה');
      return;
    }
    if (idDigits.length < 5) {
      toast.error('יש להקליד מספר תעודת זהות תקין');
      return;
    }
    if (!hasInkRef.current) {
      toast.error('יש לצייר את החתימה');
      return;
    }
    setSubmitting(true);
    try {
      const dataUrl = canvasRef.current.toDataURL('image/png');
      const res = await fetch(FN_URL, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          apikey: ANON_KEY,
          Authorization: `Bearer ${ANON_KEY}`,
        },
        body: JSON.stringify({
          token,
          signature_data: dataUrl,
          first_name: firstName.trim(),
          last_name: lastName.trim(),
          identity_number: idDigits,
          signer_name: `${firstName.trim()} ${lastName.trim()}`,
        }),
      });

      const json = await res.json();
      if (!res.ok) throw new Error(json?.error || 'החתימה נכשלה');
      setSuccess(true);
    } catch (e: any) {
      toast.error('החתימה נכשלה', { description: e?.message });
    } finally {
      setSubmitting(false);
    }
  }

  if (loading) {
    return (
      <main className="min-h-screen grid place-items-center bg-background">
        <FullPageLoading />
      </main>
    );
  }

  if (error || !doc) {
    return (
      <main className="min-h-screen grid place-items-center p-6 bg-background">
        <Card className="p-8 max-w-md text-center">
          <h1 className="text-lg font-semibold">המסמך אינו זמין</h1>
          <p className="text-sm text-muted-foreground mt-2">{error || 'הקישור אינו תקף או שפג תוקפו.'}</p>
        </Card>
      </main>
    );
  }

  if (success || doc.status === 'signed') {
    const meeting = formatMeeting(doc.tour_date);
    return (
      <main className="min-h-screen grid place-items-center p-6 bg-background" dir="rtl">
        <Card className="p-8 max-w-md text-center space-y-4">
          <CheckCircle2 className="h-12 w-12 text-success mx-auto" />
          <h1 className="text-xl font-semibold">
            {doc.property_address && meeting
              ? `תודה, נתראה ב-${doc.property_address} ב-${meeting}`
              : doc.property_address
                ? `תודה, נתראה ב-${doc.property_address}`
                : 'תודה, החתימה נרשמה'}
          </h1>
          <p className="text-sm text-muted-foreground">
            החתימה שלך על <strong>{doc.title}</strong> נרשמה והמתווך/ת קיבל/ה עדכון.
          </p>
          <Button variant="outline" onClick={() => window.close()}>
            סגור
          </Button>
        </Card>
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-muted/30" dir="rtl">
      <header className="bg-card border-b">
        <div className="max-w-3xl mx-auto px-4 py-4 flex items-center gap-3">
          <HandSignature className="h-6 w-6 text-signature" />
          <div className="flex-1 min-w-0">
            <h1 className="font-semibold truncate">{doc.title}</h1>
            <p className="text-xs text-muted-foreground">חתימה מאובטחת, חדר סגירה דיגיטלי של TORAFF</p>
          </div>
          <span className="hidden sm:flex items-center gap-1 text-xs text-muted-foreground">
            <ShieldCheck className="h-4 w-4" /> קישור מוצפן
          </span>
        </div>
      </header>

      <div className="max-w-4xl mx-auto px-4 py-6 pb-24 space-y-5 sm:px-6">
        {doc.intro_text && <Card className="whitespace-pre-wrap break-words p-4 text-base leading-7">{doc.intro_text}</Card>}
        <Card className="overflow-hidden">
          {doc.pdf_url ? (
            <PdfInlineViewer url={doc.pdf_url} className="h-[75dvh] min-h-[30rem]" />
          ) : (
            <div className="h-[40vh] grid place-items-center text-sm text-muted-foreground">
              תצוגה מקדימה לא זמינה
            </div>
          )}
        </Card>

        <div className="fixed inset-x-0 bottom-[var(--app-footer-space)] z-30 border-t border-border bg-card shadow-lg">
          <div className="mx-auto max-w-3xl">
            {/* Stays mounted while closed, so a drawn signature is kept when the panel is closed and reopened. */}
            {<div id="signature-details" hidden={!signatureOpen} className={`max-h-[72dvh] space-y-4 overflow-y-auto overscroll-contain border-b border-border p-4 sm:p-5${signatureOpen ? '' : ' hidden'}`}>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div>
                  <label className="text-sm font-medium">שם פרטי <span className="text-destructive">*</span></label>
                  <Input value={firstName} onChange={(e) => setFirstName(e.target.value)} className="mt-1" required />
                </div>
                <div>
                  <label className="text-sm font-medium">שם משפחה <span className="text-destructive">*</span></label>
                  <Input value={lastName} onChange={(e) => setLastName(e.target.value)} className="mt-1" required />
                </div>
                <div>
                  <label className="text-sm font-medium">תעודת זהות <span className="text-destructive">*</span></label>
                  <Input value={idNumber} inputMode="numeric" onChange={(e) => setIdNumber(e.target.value.replace(/\D/g, '').slice(0, 9))} className="mt-1" required />
                </div>
              </div>

              <div>
                <div className="mb-1 flex items-center justify-between">
                  <label className="text-sm font-medium">ציירו את החתימה <span className="text-destructive">*</span></label>
                  <button type="button" onClick={clearCanvas} className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground"><Eraser className="h-3 w-3" /> ניקוי</button>
                </div>
                <div className="overflow-hidden rounded-lg border bg-background">
                  <canvas
                    ref={canvasRef}
                    width={600}
                    height={180}
                    className="h-32 w-full cursor-crosshair touch-none sm:h-40"
                    onPointerDown={startDraw}
                    onPointerMove={moveDraw}
                    onPointerUp={endDraw}
                    onPointerLeave={endDraw}
                    onPointerCancel={endDraw}
                  />
                </div>
                <p className="mt-1 text-[11px] text-muted-foreground">בחתימה זו אני מאשר/ת שהחתימה האלקטרונית שווה מבחינה משפטית לחתימה ידנית על מסמך זה.</p>
              </div>

              <Button className="h-12 w-full bg-orange-500 text-base text-white hover:bg-orange-600" onClick={submit} disabled={submitting || !canSubmit}>
                {submitting ? <><Loader2 className="ml-2 h-4 w-4 animate-spin" />חותם…</> : <><HandSignature className="ml-2 h-4 w-4" />חתימה ושליחה</>}
              </Button>
              {!canSubmit && <p className="text-center text-[11px] text-muted-foreground">יש למלא שם פרטי, שם משפחה, תעודת זהות ולצייר חתימה.</p>}
            </div>}
            <button type="button" className="flex h-12 w-full items-center justify-center gap-2 px-4 text-sm font-semibold text-foreground hover:bg-muted/60" aria-expanded={signatureOpen} aria-controls="signature-details" onClick={() => setSignatureOpen(open => !open)}>
              <HandSignature className="h-5 w-5 text-signature" />
              {signatureOpen ? 'סגירת הפרטים והחתימה' : 'פרטים וחתימה'}
              {signatureOpen ? <ChevronDown className="h-4 w-4" /> : <ChevronUp className="h-4 w-4" />}
            </button>
          </div>
        </div>
      </div>
    </main>
  );
}
