import { ArrowLeft, GraduationCap, CircleHelp, Eye, Info, MessageCircle, TriangleAlert, UserPlus } from 'lucide-react';
import type { ReactNode } from 'react';
import { Button } from '@/components/ui/button';
import { Link } from '@/lib/router-compat';
import { useBrokersOnly } from '@/hooks/usePlatformMode';
import { FaqTopicList, useRoleFaqs } from '@/components/faq/FaqDialog';
import { RitaAvatar } from '@/components/RitaAvatar';
import { WhatsAppIcon } from '@/components/properties/WhatsAppIcon';
import { humanSupportLink } from '@/lib/humanSupport';
import { FeaturedGuidesLinks } from './FeaturedGuidesLinks';

/** Inline, so no theme or global rule can turn it grey. */
const GREEN = { backgroundColor: '#29a845', color: '#ffffff', opacity: 1 } as const;

/** Free signup, with what it does not ask for right under it. */
function SignupCta() {
  return <div className="flex flex-col items-center gap-2 py-2 text-center">
    <Button asChild style={GREEN} className="h-12 w-full max-w-sm gap-2 text-lg font-bold hover:brightness-95"><Link to="/auth?mode=signup"><UserPlus className="h-5 w-5" aria-hidden="true" />הרשמה חינם</Link></Button>
    <p className="text-sm text-muted-foreground">ללא דמי מנוי. ללא כרטיס אשראי.</p>
  </div>;
}

function Card({ icon, title, children }: { icon: ReactNode; title: string; children: ReactNode }) {
  return <section className="rounded-2xl border border-border bg-card p-5">
    <h2 className="mb-3 flex items-center gap-2.5 text-xl font-bold text-foreground"><span className="flex h-7 w-7 shrink-0 items-center justify-center [&_svg]:h-7 [&_svg]:w-7">{icon}</span>{title}</h2>
    {children}
  </section>;
}

const row = 'flex min-h-12 w-full items-center gap-3 rounded-lg px-2 text-start text-base font-medium hover:bg-muted';

/** Below the slides: everything the visitor menu offers, laid out on the page (legal links stay in the menu only). */
export function GuestHomeMore({ onRita }: { onRita: () => void }) {
  const brokersOnly = useBrokersOnly();
  const { generalFaqs } = useRoleFaqs();
  const demo = brokersOnly ? '/demo/broker/dashboard' : '/demo';
  return <div dir="rtl" className="mt-8 space-y-4 border-t border-border px-1 pt-8">
    <Card icon={<Eye className="text-primary" />} title="חשבון הדגמה, בלי הרשמה">
      <p className="text-base leading-relaxed text-muted-foreground">נכנסים למשרד מלא עם נכסים, לקוחות, משימות וקמפיינים לדוגמה, ומנסים הכול בלי להתחבר.</p>
      <Button variant="outline" className="mt-4 h-12 w-full gap-2 border-primary text-base font-bold text-primary" onClick={() => window.location.assign(demo)}>כניסה לחשבון ההדגמה<ArrowLeft className="h-5 w-5" aria-hidden="true" /></Button>
    </Card>
    <SignupCta />
    <Card icon={<Info className="text-destructive" />} title="מה זה TORAFF?">
      <p className="text-base leading-relaxed text-muted-foreground">TORAFF היא סביבת העבודה למתווכי נדל״ן ולמשרדי תיווך: הנכסים, הלקוחות, השיחות והמשימות במערכת אחת בעברית, עם ריטה, סוכנת ה־AI שעונה, מסננת ומשווקת בשבילך. בלי מנוי חודשי, משלמים רק על מה שמשתמשים.</p>
      <Link to="/about-toraff" className="mt-3 inline-flex items-center gap-1 text-base font-semibold text-primary hover:underline">להכיר את TORAFF<ArrowLeft className="h-4 w-4" aria-hidden="true" /></Link>
    </Card>
    <Card icon={<GraduationCap style={{ color: '#7c3aed' }} />} title="מדריכים ומחשבונים למתווכים">
      <FeaturedGuidesLinks />
    </Card>
    <Card icon={<CircleHelp className="text-primary" />} title="שאלות ותשובות">
      <FaqTopicList items={generalFaqs} prefix="home" hideAbout />
      <Link to="/faq" className="mt-3 inline-flex items-center gap-1 text-base font-semibold text-primary hover:underline">לכל השאלות<ArrowLeft className="h-4 w-4" aria-hidden="true" /></Link>
    </Card>
    <Card icon={<MessageCircle className="text-social-whatsapp" />} title="יצירת קשר">
      <div className="space-y-1">
        <button type="button" className={row} onClick={onRita}><RitaAvatar className="h-7 w-7 shrink-0" />שיחה עם ריטה</button>
        <a className={row} href={humanSupportLink()} target="_blank" rel="noopener noreferrer"><WhatsAppIcon className="h-7 w-7 shrink-0 text-social-whatsapp" />שיחה עם נציג אנושי בוואטסאפ</a>
        <Link className={row} to="/feedback"><TriangleAlert className="h-7 w-7 shrink-0 text-destructive" />דווחו לנו על תקלה או רעיון</Link>
      </div>
    </Card>
    <SignupCta />
  </div>;
}
