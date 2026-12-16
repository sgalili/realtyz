import { Link } from '@/lib/router-compat';
import { useBrokersOnly } from '@/hooks/usePlatformMode';

export const BROKERAGE_COMMISSION_TITLE = 'עמלות תיווך ותנאי שירות';
type Props = { audience?: 'buyer' | 'renter' | 'seller' | 'landlord' | null };

/** Short workflow notice; the full official disclosure lives only in Terms. */
export default function BrokerageCommissionDisclosure({ audience }: Props) {
  const brokersOnly = useBrokersOnly();
  // Buyers pay TORAFF no brokerage fee, and a brokers-only system shows no TORAFF fee at all.
  if (!audience || audience === 'buyer' || brokersOnly) return null;
  const text = audience === 'renter'
      ? 'לשוכרים: עמלת התיווך של TORAFF היא 10% משכר דירה של חודש אחד בלבד.'
      : audience === 'seller'
        ? 'למוכרים: תנאי השירות ועמלת התיווך נקבעים לפי הסכם התיווך הספציפי החתום עמכם.'
        : 'למשכירים: תנאי השירות ועמלת התיווך נקבעים לפי הסכם התיווך הספציפי החתום עמכם.';
  return (
    <aside dir="rtl" aria-label="תנאי התיווך הרלוונטיים" className="min-w-0 text-xs leading-relaxed text-muted-foreground">
      <p>{text} <Link to="/terms#brokerage-commissions" className="font-semibold text-primary underline underline-offset-4">תנאי התיווך</Link></p>
    </aside>
  );
}
