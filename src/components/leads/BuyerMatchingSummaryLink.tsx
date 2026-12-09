import { Button } from '@/components/ui/button';
import { useBuyerSearch } from '@/hooks/useBuyerSearch';

export function BuyerMatchingSummaryLink({ leadId, onOpen }: { leadId: string; onOpen?: () => void }) {
  const { data } = useBuyerSearch(leadId);
  const job = data?.[0];
  const active = job?.status === 'queued' || job?.status === 'searching';
  const count = job?.matched_count ?? 0;
  const formattedCount = count.toLocaleString('en-US');
  const text = !job
    ? 'התאמת נכסים'
    : active
      ? count > 0 ? `נמצאו ${formattedCount} התאמות · החיפוש פעיל` : 'מחפש התאמות…'
      : job.status === 'failed'
        ? 'חיפוש ההתאמות לא הושלם'
        : `נמצאו ${formattedCount} התאמות`;

  const scrollToMatches = () => {
    onOpen?.();
    window.setTimeout(() => document.getElementById(`buyer-matching-${leadId}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 80);
  };

  return (
    <div className="mt-1 flex justify-center">
      <Button
        type="button"
        variant="link"
        size="sm"
        className="h-9 rounded-none border-b-2 border-dotted border-primary px-2 text-base font-extrabold text-primary no-underline hover:no-underline"
        aria-controls={`buyer-matching-${leadId}`}
        onClick={scrollToMatches}
      >
        {text}
      </Button>
    </div>
  );
}
