import { useState } from 'react';
import { BookOpen, AlertTriangle } from 'lucide-react';
import { PERSONAL_WA_LIMITS } from '@/lib/personalWhatsAppCampaignPolicy';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog';

export function WhatsAppSafeUsageGuide() {
  const [open, setOpen] = useState(false);
  return <>
    <Button type="button" variant="outline" className="mt-3 gap-2 whitespace-normal" onClick={() => setOpen(true)}>
      <BookOpen className="h-4 w-4 shrink-0" />מדריך פעילות בטוחה
    </Button>
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent dir="rtl" className="max-w-xl max-h-[85dvh] overflow-y-auto text-right">
        <DialogHeader className="text-right">
          <DialogTitle>מדריך פעילות בטוחה בוואטסאפ</DialogTitle>
          <DialogDescription className="text-right">קבוצות וסטורי באמצעות מספר וואטסאפ אישי וחיבור Green API</DialogDescription>
        </DialogHeader>
        <div role="note" className="border-s-4 border-warning bg-warning/10 p-4 text-foreground">
          <p className="flex items-center gap-2 font-semibold"><AlertTriangle className="h-5 w-5 shrink-0 text-warning" />המספר האישי שלך עלול להיחסם</p>
          <p className="mt-2 leading-relaxed">WhatsApp אוכפת כללים מחמירים נגד ספאם ואוטומציה במספרים אישיים המחוברים לכלים חיצוניים או ל-API. שליחה אוטומטית בתדירות גבוהה, הודעות חוזרות או פניות לא רצויות עלולות לגרום להגבלות זמניות או לחסימה קבועה של מספר הוואטסאפ האישי שלך.</p>
          <p className="mt-2 font-semibold">מכסות והשהיות מצמצמות סיכון בלבד. אין כמות או קצב שמבטיחים הגנה מחסימה, וחיבור Green API אינו מבטל את כללי WhatsApp.</p>
        </div>
        <p className="leading-relaxed text-foreground">עד {PERSONAL_WA_LIMITS.batch} יעדים בקמפיין, {PERSONAL_WA_LIMITS.daily} ניסיונות שליחה ביום ו-{PERSONAL_WA_LIMITS.statusDaily} פרסומי סטורי ביום. מרווח של 2–5 דקות בין שליחות ולפחות 30 דקות בין קמפיינים. אלה מגבלות זהירות, לא הבטחה נגד חסימה.</p>
        <ul className="list-disc space-y-3 ps-5 leading-relaxed text-foreground">
          <li>שמרו על נפח פעילות מתון. אל תנסו למלא מכסה רק מפני שהיא זמינה.</li>
          <li>רווחו בין קמפיינים, בין שליחות לקבוצות ובין פרסומי סטורי. אל תפעילו כמה קמפיינים כדי לעקוף מגבלות.</li>
          <li>התאימו כל הודעה לנושא הקבוצה ולכללים שקבעו מנהליה. פרסמו רק במקום שבו התוכן רצוי ומותר.</li>
          <li>אל תפיצו אותו קישור או אותו נוסח שוב ושוב לקבוצות רבות בפרק זמן קצר.</li>
          <li>כבדו בקשות להפסיק לקבל הודעות והימנעו מפניות לא רצויות.</li>
          <li>בדקו את WhatsApp בטלפון. אם מופיעה אזהרה, הגבלה או האטה חריגה, עצרו את הפעילות ואל תנסו לעקוף אותה.</li>
          <li>השתמשו רק בחיבור האישי שלכם. אין להשתמש במספר הסריקה או במספר אישי של משתמש אחר.</li>
        </ul>
        <Button type="button" variant="outline" className="self-start" onClick={() => setOpen(false)}>סגירה</Button>
      </DialogContent>
    </Dialog>
  </>;
}