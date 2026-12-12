import { Button } from '@/components/ui/button';
import { AudioLines, Building2, CircleDashed, Contact, MessageSquareText, NotebookPen, PhoneCall, Send, UserRound, UsersRound, type LucideIcon } from 'lucide-react';

/** One line icon and one color per WhatsApp campaign feature, shared by every screen that shows the same feature. */
export const WA_FEATURES = {
  contacts: { label: 'אנשי קשר', icon: UserRound, token: '--wa-contacts' },
  groups: { label: 'קבוצות', icon: UsersRound, token: '--wa-groups' },
  story: { label: 'סטורי', icon: CircleDashed, token: '--social-whatsapp' },
  clients: { label: 'לקוחות', icon: Contact, token: '--wa-clients' },
  free: { label: 'הודעה חופשית', icon: MessageSquareText, token: '--wa-free' },
  property: { label: 'קידום נכס', icon: Building2, token: '--wa-property' },
  precall: { label: 'הזמנה לשיחה עם ריטה', icon: PhoneCall, token: '--wa-call' },
  recorded: { label: 'הודעה מוקלטת', icon: AudioLines, token: '--wa-recorded' },
  drafts: { label: 'טיוטות', icon: NotebookPen, token: '--wa-drafts' },
  templates: { label: 'הודעה ראשונית מתבנית', icon: MessageSquareText, token: '--wa-free' },
  active: { label: 'שיחה פעילה', icon: Contact, token: '--wa-contacts' },
  create: { label: 'יצירת תבנית חדשה', icon: NotebookPen, token: '--wa-drafts' },
  sent: { label: 'הודעות שנשלחו', icon: Send, token: '--wa-sent' },
} satisfies Record<string, { label: string; icon: LucideIcon; token: string }>;
export type WaFeature = keyof typeof WA_FEATURES;

export function WaFeatureIcon({ feature, className = '!h-12 !w-12' }: { feature: WaFeature; className?: string }) {
  const { icon: Icon, token } = WA_FEATURES[feature];
  return <Icon aria-hidden className={`shrink-0 ${className}`} strokeWidth={1.8} style={{ color: `hsl(var(${token}))` }} />;
}

/** Large clean tile with a colored line icon; used for audience and content choices. */
export function WaFeatureTile({ feature, label, active, onClick, suffix }: { feature: WaFeature; label?: string; active?: boolean; onClick: () => void; suffix?: string }) {
  return <Button variant="ghost" type="button" data-primary-action="false" onClick={onClick} aria-pressed={active}
    className={`flex h-auto min-h-24 min-w-0 flex-col items-center justify-center gap-2 rounded-lg !border-0 !bg-transparent !bg-none !shadow-none px-2 py-3 text-center text-[16px] font-bold text-foreground transition-colors hover:bg-muted/40 focus-visible:outline-2 focus-visible:outline-ring ${active ? 'ring-2 ring-success/40' : ''}`}>
    <WaFeatureIcon feature={feature} className="!h-16 !w-16" />
    <span className="whitespace-normal leading-snug !text-foreground">{label ?? WA_FEATURES[feature].label}{suffix}</span>
  </Button>;
}
