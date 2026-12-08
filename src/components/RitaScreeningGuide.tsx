import { CircleHelp, ListChecks, MessagesSquare, PencilLine, Phone, Save, Users } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { useCampaignPricing } from '@/hooks/useCampaignPricing';
import { campaignServicePrice, formatCampaignCredits } from '@/lib/campaignServicePricing';

const modules = [
  {
    title: 'לידים',
    icon: Users,
    iconClass: 'text-[hsl(var(--nav-contacts))]',
    backgroundClass: 'bg-success/10',
    description: 'כותבים שאלות שמאתרות את הצורך האמיתי של הליד, למשל עיר או אזור, תקציב, מספר חדרים ומועד כניסה. כך ריטה יכולה להבין מי מתאים להמשך טיפול.',
  },
  {
    title: 'קמפיינים',
    icon: ListChecks,
    iconClass: 'text-[hsl(var(--nav-posts))]',
    backgroundClass: 'bg-primary/10',
    description: 'מגדירים אילו פרטים ריטה תבקש ממתעניינים שהגיבו לקמפיין, למשל סוג הנכס, האזור המועדף וטווח התקציב, כדי להמשיך את השיחה בצורה ממוקדת.',
  },
  {
    title: 'צ׳אטים',
    icon: MessagesSquare,
    iconClass: 'text-[hsl(var(--nav-chats))]',
    backgroundClass: 'bg-accent/10',
    description: 'קובעים אילו פרטים חסרים כדי להבין פנייה ולכוון אותה נכון. עדיף שאלות קצרות וברורות, בלי לבקש שוב מידע שכבר התקבל בשיחה.',
  },
];

const steps = [
  { icon: ListChecks, text: 'בוחרים את הלשונית המתאימה: לידים, קמפיינים או צ׳אטים.' },
  { icon: PencilLine, text: 'כותבים שאלה אחת ברורה בכל שורה ומוסיפים שאלות נוספות לפי הצורך.' },
  { icon: Save, text: 'לוחצים על שמירת שאלות. ההגדרות נשמרות בנפרד לכל מודול ולמרחב העבודה הפעיל.' },
];

export function RitaScreeningGuide({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        data-fullscreen
        dir="rtl"
        className="!left-0 !top-0 flex !h-[100dvh] !w-screen !max-w-none !translate-x-0 !translate-y-0 flex-col overflow-hidden !rounded-none border-0 p-0 shadow-none"
      >
        <DialogHeader className="shrink-0 space-y-3 border-b border-border bg-background px-5 pb-5 pt-14 text-right sm:px-10 sm:pb-6 sm:pt-16">
          <DialogTitle className="flex items-center gap-3 text-2xl leading-tight sm:text-3xl">
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary"><CircleHelp className="h-6 w-6" /></span>
            איך שאלות סינון עוזרות לריטה?
          </DialogTitle>
          <DialogDescription className="max-w-3xl text-base leading-7 sm:text-lg sm:leading-8">
            שאלות סינון הן שאלות קצרות שריטה שואלת כדי להבין את הצורך, לאסוף פרטים חשובים ולהמשיך את הטיפול בצורה מדויקת יותר.
          </DialogDescription>
        </DialogHeader>

        <div className="min-h-0 flex-1 overflow-y-auto">
          <main className="mx-auto w-full max-w-4xl space-y-6 px-5 py-6 sm:px-10 sm:py-8">
            <section className="rounded-2xl border border-border bg-card p-5 sm:p-6" aria-labelledby="screening-guide-setup">
              <h2 id="screening-guide-setup" className="mb-4 flex items-center gap-2 text-xl font-semibold sm:text-2xl"><PencilLine className="h-6 w-6 text-primary" />איך מגדירים?</h2>
              <ol className="space-y-4">
                {steps.map((step, index) => <li key={step.text} className="flex items-start gap-3 text-base leading-7 sm:text-lg sm:leading-8">
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-primary/10 text-sm font-bold text-primary">{index + 1}</span>
                  <step.icon className="mt-1 h-5 w-5 shrink-0 text-primary" />
                  <span>{step.text}</span>
                </li>)}
              </ol>
            </section>

            <section aria-labelledby="screening-guide-modules">
              <h2 id="screening-guide-modules" className="mb-4 text-xl font-semibold sm:text-2xl">מה כדאי לשאול בכל מודול?</h2>
              <div className="grid gap-4 md:grid-cols-3">
                {modules.map(module => <article key={module.title} className="rounded-2xl border border-border bg-card p-5">
                  <div className={`mb-3 flex h-11 w-11 items-center justify-center rounded-xl ${module.backgroundClass}`}><module.icon className={`h-6 w-6 ${module.iconClass}`} /></div>
                  <h3 className="mb-2 text-xl font-semibold">{module.title}</h3>
                  <p className="text-base leading-7 text-muted-foreground sm:text-lg sm:leading-8">{module.description}</p>
                </article>)}
              </div>
            </section>

            <section className="flex items-start gap-3 rounded-2xl bg-muted p-5 text-base leading-7 sm:text-lg sm:leading-8">
              <Phone className="mt-1 h-6 w-6 shrink-0 text-destructive" />
              <p><strong>טיפ לניסוח:</strong> שואלים רק מה שבאמת צריך לדעת כדי להמשיך. למשל, ״מה טווח התקציב שלך?״ ברור וקצר יותר משאלה ארוכה שמכילה כמה נושאים.</p>
            </section>
          </main>
        </div>

        <div className="shrink-0 border-t border-border bg-background p-4 sm:px-10">
          <Button type="button" className="h-12 w-full bg-success text-base text-success-foreground hover:bg-success/90 sm:mx-auto sm:flex sm:max-w-sm" onClick={() => onOpenChange(false)}>הבנתי, חזרה להגדרות</Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

export function RitaVoiceGuide({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const { data: prices = [], isPending, isError, refetch } = useCampaignPricing(open);
  const callPrice = campaignServicePrice('ai-call', prices);
  const recordingPrice = campaignServicePrice('ivr', prices);

  return <Dialog open={open} onOpenChange={onOpenChange}>
    <DialogContent dir="rtl" className="flex max-h-[calc(100dvh-2rem)] max-w-2xl flex-col overflow-hidden p-0">
      <DialogHeader className="shrink-0 border-b border-border px-5 pb-4 pt-12 text-right">
        <DialogTitle className="flex items-center gap-2 text-xl"><CircleHelp className="h-6 w-6 shrink-0 text-primary" />איך עובד המענה הקולי של ריטה?</DialogTitle>
        <DialogDescription className="text-base leading-7">שיחה בקול עם ריטה, שמקשיבה ומשיבה לפי תוכן השיחה והמידע שהוגדר עבורה.</DialogDescription>
      </DialogHeader>
      <div className="min-h-0 space-y-5 overflow-y-auto px-5 py-5 text-base leading-7">
        <section className="space-y-2">
          <h2 className="text-lg font-semibold">איך ריטה עונה בפועל?</h2>
          <p>ריטה מציגה את עצמה כעוזרת דיגיטלית, מקשיבה לפונה ומשיבה בקול בעברית. היא יכולה לברר את הצורך ולשאול את שאלות הסינון שהוגדרו, בהתאם למידע ולהרשאות של השיחה. זו שיחה עם תשובות מותאמות, ולא הודעה מוקלטת שמושמעת לכולם.</p>
        </section>
        <section className="space-y-2">
          <h2 className="text-lg font-semibold">איפה ומתי זה זמין?</h2>
          <p>שיחות טלפון עם ריטה זמינות דרך פעולות החיוג וקמפיין שיחת ריטה, לאחר אישור ובהתאם לחיבור שירות השיחות ולזכאות החשבון. מענה לשיחות נכנסות דורש מספר שמחובר ומוגדר למענה של ריטה.</p>
          <p>הפעלת המתג לבדה אינה מפנה שיחות מהטלפון האישי כשאין מענה. הודעות בוואטסאפ, בפייסבוק ובצ׳אט הן ערוצים נפרדים ואינן הופכות לשיחות טלפון או לשיחות קוליות בתוך האפליקציות האלה.</p>
        </section>
        <section className="space-y-2">
          <h2 className="text-lg font-semibold">אישור ושליטה</h2>
          <p>חיוג, הקלטת שיחה ושליחת מידע דורשים את ההסכמה המתאימה. אישור לשיחה חל עד לסיומה, בגבולות שאושרו, ואינו מאשר שיחות נוספות. במצב חצי אוטומט ריטה מכינה טיוטות להודעות בלבד ולא שולחת אותן בלי אישור. מצב זה אינו אישור לחיוג.</p>
        </section>
        <section className="space-y-2">
          <h2 className="text-lg font-semibold">מה העלות?</h2>
          {isPending ? <p role="status">טוענים את המחירון העדכני…</p> : isError || !callPrice || !recordingPrice ? <div className="space-y-2"><p role="status">לא ניתן להציג כרגע את המחיר העדכני. בדקו את המחיר לפני אישור השיחה.</p><Button type="button" variant="outline" onClick={() => void refetch()}>טעינת המחיר מחדש</Button></div> : <>
            <p><strong>שיחה עם ריטה:</strong> {formatCampaignCredits(callPrice.credits)} לדקה לפי המחירון העדכני. משך השימוש בפועל משמש לחישוב העלות. המחיר והאומדן מוצגים לפני אישור החיוג.</p>
            <p><strong>הודעה טלפונית מוקלטת:</strong> {formatCampaignCredits(recordingPrice.credits)} לדקה. זהו שירות נפרד שמשמיע הקלטה ואינו מנהל שיחה.</p>
          </>}
          <p>עלות הודעות בוואטסאפ ועלות החיבור האישי נפרדות מעלות שיחות הטלפון. ניסיון או מנוי לוואטסאפ אישי אינם כוללים שיחות עם ריטה ללא חיוב.</p>
        </section>
      </div>
      <div className="shrink-0 border-t border-border bg-background p-4">
        <Button type="button" className="h-12 w-full bg-success text-base text-success-foreground hover:bg-success/90" onClick={() => onOpenChange(false)}>הבנתי, חזרה להגדרות</Button>
      </div>
    </DialogContent>
  </Dialog>;
}
