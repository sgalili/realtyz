import { useState } from 'react';
import { CheckCircle2, ExternalLink, ShieldCheck, XCircle } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { BottomActionSheet } from '@/components/ui/bottom-action-sheet';

/** Short rules for the official WhatsApp (Meta Cloud API), next to the send dock like the personal WhatsApp rules. */
export function OfficialWhatsAppRulesButton() {
  const [open, setOpen] = useState(false);
  return <>
    <Button type="button" variant="ghost" size="icon" aria-label="כללי שימוש בטוח בוואטסאפ של ריטה" title="כללי שימוש בטוח" className="wa-bare-icon h-10 w-10 shrink-0 p-0 text-foreground" onClick={() => setOpen(true)}><ShieldCheck className="h-6 w-6" /></Button>
    <BottomActionSheet handleOnly open={open} onOpenChange={setOpen} hideTitle title="כללי שימוש בטוח בוואטסאפ של ריטה">
      <section dir="rtl" className="space-y-3 rounded-xl border p-4 text-start" aria-labelledby="official-wa-rules-title">
        <h3 id="official-wa-rules-title" className="text-lg font-bold">כללים לשימוש בטוח ונכון בוואטסאפ של ריטה</h3>
        <div>
          <p className="flex items-center gap-2 font-semibold text-success"><CheckCircle2 className="h-5 w-5" aria-hidden />מותר ומומלץ</p>
          <ul className="list-disc space-y-1 ps-5">
            <li>לשלוח רק למי שנתן הסכמה לקבל הודעות מהעסק</li>
            <li>פנייה יזומה, או אחרי 24 שעות מההודעה האחרונה של הלקוח: רק בתבנית שאושרה על ידי Meta</li>
            <li>בתוך 24 שעות מהודעת הלקוח אפשר לענות בטקסט חופשי</li>
            <li>לכבד מיד כל בקשה להסרה ולהפסיק לשלוח</li>
          </ul>
        </div>
        <div>
          <p className="flex items-center gap-2 font-semibold text-destructive"><XCircle className="h-5 w-5" aria-hidden />אסור</p>
          <ul className="list-disc space-y-1 ps-5">
            <li>רשימות קנויות או נמענים שלא ביקשו</li>
            <li>תוכן מטעה, הימורים, או כל מה שאסור במדיניות המסחר של WhatsApp</li>
            <li>שליחה חוזרת למי שחסם או ביקש להסיר</li>
          </ul>
        </div>
        <div>
          <p className="font-semibold">מגבלות וכמויות</p>
          <ul className="list-disc space-y-1 ps-5">
            <li>מספר חדש מתחיל במגבלה של כ 250 נמענים חדשים ביממה, והיא עולה בהדרגה לפי האיכות והנפח</li>
            <li>חסימות ודיווחים מורידים את דירוג האיכות, ועלולים להקטין את המגבלה או לעצור תבנית</li>
            <li>כל שיחה מחויבת לפי סוג התבנית (שיווק, שירות או אימות)</li>
          </ul>
        </div>
        <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
          <a href="https://business.whatsapp.com/policy" target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 font-semibold text-primary underline-offset-4 hover:underline">מדיניות WhatsApp Business<ExternalLink className="h-3.5 w-3.5" /></a>
          <a href="https://developers.facebook.com/docs/whatsapp/messaging-limits" target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 font-semibold text-primary underline-offset-4 hover:underline">מגבלות שליחה של Meta<ExternalLink className="h-3.5 w-3.5" /></a>
        </div>
      </section>
    </BottomActionSheet>
  </>;
}
