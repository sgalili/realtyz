import { useQuery } from '@tanstack/react-query';
import { Loader2 } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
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

/** The usage price list itself, shown inside the wallet page (never in a window). */
export function UsagePriceList() {
  const { data = [], isLoading, isError, refetch } = useQuery({
    queryKey: ['action-pricing'],
    staleTime: 0,
    queryFn: async () => {
      const { data, error } = await supabase.from('action_pricing')
        .select('action_key,label_he,unit_he,price_agorot').order('sort_order');
      if (error) throw error;
      return (data ?? []) as PriceRow[];
    },
  });
  if (isLoading) return <div className="flex justify-center p-6" role="status" aria-label="טוען מחירון"><Loader2 className="h-5 w-5 animate-spin text-primary" /></div>;
  if (isError) return <div className="space-y-3"><p className="text-sm text-destructive">לא ניתן לטעון את המחירון</p><Button variant="outline" onClick={() => void refetch()}>ניסיון נוסף</Button></div>;
  if (data.length === 0) return <p className="text-sm text-muted-foreground">המחירון אינו זמין כרגע</p>;
  return <dl className="divide-y divide-border">{data.filter((row) => row.action_key !== 'group_post').map((row) => {
    const meta = ACTION_META[row.action_key];
    const Icon = meta?.icon;
    const override = ROW_OVERRIDES[row.action_key];
    const label = override?.label ?? row.label_he;
    const unit = override?.unit ?? `ל${row.unit_he}`;
    return (
      <div key={row.action_key} className="flex items-start gap-3 py-3">
        {/* Bare icon, no circle, lined up with the row's first text line. */}
        <span className={`mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center ${(meta?.tone ?? '').split(' ').filter(c => c.startsWith('text-')).join(' ')}`} aria-hidden="true">
          {row.action_key === 'rita_chat'
            ? <RitaAvatar className="h-6 w-6" />
            : row.action_key === 'daily_buyer_scan'
            ? <img src={yad2Symbol.url} alt="" className="h-6 w-6 rounded object-contain" />
            : row.action_key === 'social_post' || row.action_key === 'instagram_post'
              ? <BrandLogo platform={row.action_key === 'social_post' ? 'facebook' : 'instagram'} className="h-6 w-6" />
              : Icon ? <Icon className="h-6 w-6" /> : null}
        </span>
        <dt className="min-w-0 flex-1 text-base font-medium">
          <span className={row.action_key === 'social_post' || row.action_key === 'instagram_post' ? 'block whitespace-nowrap text-[clamp(11px,3.4vw,16px)]' : undefined}>{label}</span>
          <span className="block text-sm font-normal text-muted-foreground">{unit}</span>
        </dt>
        <dd className="shrink-0 text-base font-bold tabular-nums">{fmtCreditsShort(agorotToCredits(Number(row.price_agorot)))}</dd>
      </div>
    );
  })}</dl>;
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
