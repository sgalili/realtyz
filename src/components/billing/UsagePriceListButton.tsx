import { useQuery } from '@tanstack/react-query';
import { AudioLines, Loader2, Mail, Speech } from 'lucide-react';
import { useState } from 'react';
import { useNavigate } from '@/lib/router-compat';
import { OfficialWhatsAppIcon } from '@/components/social/BrandLogo';
import { usePersonalWhatsAppSetup } from '@/components/profile/PersonalWhatsAppSubscriptionCard';
import { PersonalWaCancel } from '@/components/billing/GrowSubscriptionPurchase';
import { formatPhoneDisplay } from '@/lib/formatPhone';
import { supabase } from '@/integrations/supabase/client';
import { getPublicActionPricing } from '@/lib/publicPricing.functions';
import { ACTION_META, agorotToCredits, fmtCreditsShort } from '@/lib/credits';
import { BrandLogo } from '@/components/social/BrandLogo';
import { Button } from '@/components/ui/button';
import { RitaAvatar } from '@/components/RitaAvatar';
import yad2Symbol from '@/assets/yad2-source-symbol.png.asset.json';

type PriceRow = { action_key: string; label_he: string; unit_he: string; price_agorot: number };

/** ניסוח ספציפי לשורות המחירון — עוקף את הטקסט הנשמר ב-action_pricing לתצוגה בלבד. */
const ROW_OVERRIDES: Record<string, { label?: string; unit?: string }> = {
  whatsapp_marketing: { unit: 'לחלון הודעות של 24 שעות' },
  sms: { unit: 'להודעה עד 210 תווים' },
  ai_heavy: { label: 'ניתוח נכס וחילוץ נתונים חכם ב-AI' },
  social_post: { label: 'יצירה ופרסום פוסט Facebook בקבוצה', unit: 'לפוסט, כולל כתיבה ופרסום' },
  instagram_post: { label: 'יצירה ופרסום פוסט Instagram', unit: '(עד שלוש גרסאות)' },
  rita_chat: { label: 'צ׳אט עם ריטה באפליקציה' },
  ivr_minute: { label: 'הודעה טלפונית מוקלטת' },
  daily_buyer_scan: { label: 'סריקה יומית לאיתור נכסים מיד 2', unit: 'שתי סריקות ללקוח ביום' },
};

/** The order the rows are shown in, whatever their order in the table. */
const ROW_ORDER = ['social_post', 'instagram_post', 'whatsapp_marketing', 'sms', 'email', 'ivr_minute', 'ai_call_minute', 'daily_buyer_scan', 'ai_heavy', 'rita_chat', 'ai_voice_app_minute'];
const rank = (key: string) => { const i = ROW_ORDER.indexOf(key); return i < 0 ? ROW_ORDER.length : i; };

/** The usage price list itself, shown inside the wallet page (never in a window). */
export function UsagePriceList({ publicSource = false }: { publicSource?: boolean } = {}) {
  const { data = [], isLoading, isError, refetch } = useQuery({
    queryKey: ['action-pricing', publicSource],
    staleTime: 0,
    queryFn: async () => {
      if (publicSource) return (await getPublicActionPricing()) as PriceRow[];
      const { data, error } = await supabase.from('action_pricing')
        .select('action_key,label_he,unit_he,price_agorot').order('sort_order');
      if (error) throw error;
      return (data ?? []) as PriceRow[];
    },
  });
  if (isLoading) return <div className="flex justify-center p-6" role="status" aria-label="טוען מחירון"><Loader2 className="h-5 w-5 animate-spin text-primary" /></div>;
  if (isError) return <div className="space-y-3"><p className="text-sm text-destructive">לא ניתן לטעון את המחירון</p><Button variant="outline" onClick={() => void refetch()}>ניסיון נוסף</Button></div>;
  if (data.length === 0) return <p className="text-sm text-muted-foreground">המחירון אינו זמין כרגע</p>;
  return <dl className="divide-y divide-border">{[...data].filter((row) => row.action_key !== 'group_post').sort((a, b) => rank(a.action_key) - rank(b.action_key)).map((row) => {
    const meta = ACTION_META[row.action_key];
    const Icon = meta?.icon;
    const override = ROW_OVERRIDES[row.action_key];
    const label = override?.label ?? row.label_he;
    const unit = override?.unit ?? `ל${row.unit_he}`;
    return (
      <div key={row.action_key} className="flex flex-wrap items-start gap-x-3 py-3">
        {/* Bare icon, no circle, lined up with the row's first text line. */}
        <span className={`mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center ${(meta?.tone ?? '').split(' ').filter(c => c.startsWith('text-')).join(' ')}`} aria-hidden="true">
          {row.action_key === 'rita_chat' ? <RitaAvatar className="h-6 w-6" />
            : row.action_key === 'daily_buyer_scan' ? <img src={yad2Symbol.url} alt="" className="h-6 w-6 rounded object-contain" />
            : row.action_key === 'social_post' || row.action_key === 'instagram_post' ? <BrandLogo platform={row.action_key === 'social_post' ? 'facebook' : 'instagram'} className="h-6 w-6" />
            : row.action_key === 'whatsapp_marketing' ? <OfficialWhatsAppIcon size={24} />
            : row.action_key === 'email' ? <Mail className="h-6 w-6" style={{ color: '#dc2626' }} />
            : row.action_key === 'ai_voice_app_minute' ? <Speech className="h-6 w-6" style={{ color: 'hsl(var(--deal-blue))' }} />
            : row.action_key === 'ivr_minute' ? <AudioLines className="h-6 w-6 text-recorded" />
            : Icon ? <Icon className="h-6 w-6" /> : null}
        </span>
        {/* The title stays on one line; when it meets the price, the price moves down a line. */}
        <dt className={`${row.action_key === 'social_post' || row.action_key === 'instagram_post' ? '' : 'min-w-0 '}flex-1 text-base font-medium`}>
          <span className={row.action_key === 'social_post' || row.action_key === 'instagram_post' ? 'block whitespace-nowrap' : undefined}>{label}</span>
          <span className="block text-sm font-normal text-muted-foreground">{unit}</span>
        </dt>
        <dd className="ms-auto shrink-0 text-base font-bold tabular-nums">{fmtCreditsShort(agorotToCredits(Number(row.price_agorot)))}</dd>
      </div>
    );
  })}<PersonalWaPriceRow /></dl>;
}

/** Hero button: opens and closes the price list inside the wallet page. */
export function UsagePriceListButton() {
  return (
    <Button variant="ghost" onClick={() => window.dispatchEvent(new Event('wallet:toggle-pricelist'))} aria-label="מחירון שימוש בקרדיטים" title="מחירון שימוש בקרדיטים"
      className="h-9 gap-1 px-2 text-sm font-semibold text-primary-foreground hover:bg-primary-foreground/15 hover:text-primary-foreground">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="h-5 w-5" aria-hidden="true"><path d="M4 20V4h6a4 4 0 0 1 4 4v8M10 8v12h6a4 4 0 0 0 4-4V4" /></svg>
      מחירון
    </Button>
  );
}

/** Last row: the personal WhatsApp, its monthly price, and either its state with a cancel link or a free trial to start. */
function PersonalWaPriceRow() {
  const navigate = useNavigate();
  const setup = usePersonalWhatsAppSetup();
  const [cancelOpen, setCancelOpen] = useState(false);
  const plan = useQuery({
    queryKey: ['grow-my-entitlements', 'personal-wa'],
    queryFn: async () => {
      const { data } = await supabase.from('grow_subscription_entitlements').select('expires_at,plan_code,cancelled_at').eq('plan_code', 'personal_whatsapp_monthly').gt('expires_at', new Date().toISOString()).order('expires_at', { ascending: false }).limit(1);
      return (data?.[0] ?? null) as { expires_at: string; cancelled_at: string | null } | null;
    },
  });
  const stage = setup.data?.stage;
  const connected = stage === 'connected';
  const phone = (setup.data as { phone?: string | null } | undefined)?.phone;
  const start = () => navigate('/campaigns?tab=broadcast&channel=whatsapp&wa=personal');
  const link = 'font-bold underline underline-offset-2';
  return <div className="py-3">
    <div className="flex flex-wrap items-start gap-x-3">
      <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center" aria-hidden="true"><svg viewBox="0 0 24 24" className="h-6 w-6" fill="#25D366"><path d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2Zm5.4 14.1c-.2.6-1.3 1.2-1.8 1.3-.5.1-1 .1-1.7-.1a15 15 0 0 1-5.9-5.2 6.6 6.6 0 0 1-1.4-3.5c0-1.6.8-2.4 1.1-2.7.3-.3.7-.4.9-.4h.6c.2 0 .5 0 .7.6l1 2.4c.1.2.1.4 0 .6l-.4.6-.5.5c-.2.2-.3.4-.1.7a9 9 0 0 0 1.7 2.1 8 8 0 0 0 2.4 1.5c.3.1.5.1.7-.1l1-1.2c.2-.3.5-.3.8-.2l2.3 1.1c.3.2.5.2.6.4 0 .1 0 .7-.2 1.4Z" /></svg></span>
      <dt className="min-w-0 flex-1 text-base font-medium">
        חיבור לוואטסאפ האישי
        <span className="block text-sm font-normal text-muted-foreground">
          {connected
            ? <>{plan.data ? `${plan.data.cancelled_at ? 'בוטל, ' : ''}פעיל עד ${new Date(plan.data.expires_at).toLocaleDateString('he-IL')}` : 'פעיל'}{phone ? <> · <span dir="ltr">{formatPhoneDisplay(phone)}</span></> : null}
                {plan.data && !plan.data.cancelled_at && <button type="button" className={`ms-2 ${link}`} style={{ color: '#2563eb' }} onClick={() => setCancelOpen(v => !v)}>ביטול</button>}</>
            : stage === 'trial_offer'
              ? <button type="button" className={link} style={{ color: '#16a34a' }} onClick={start}>התחל 7 ימי ניסיון חינם</button>
              : <button type="button" className={link} style={{ color: '#16a34a' }} onClick={start}>{stage === 'link' ? 'חיבור עכשיו' : 'הפעלה'}</button>}
        </span>
      </dt>
      <dd className="ms-auto shrink-0 text-base font-bold tabular-nums">59 ₪<span className="text-sm font-normal text-muted-foreground"> / לחודש</span></dd>
    </div>
    {cancelOpen && <PersonalWaCancel onDone={() => { setCancelOpen(false); void plan.refetch(); void setup.refetch(); }} onClose={() => setCancelOpen(false)} />}
  </div>;
}
