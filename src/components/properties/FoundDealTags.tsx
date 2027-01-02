import { useNavigate } from '@/lib/router-compat';
import { ENTITY_ICONS } from '@/lib/entityIcons';
import { useSidebarCounts } from '@/hooks/useSidebarCounts';
import { useAddingProperty } from '@/lib/addPropertyState';

/**
 * Found properties: the same deal tags as the all properties page, with the view switch in their row.
 * "נכסים שמצאתי" is on; sale or rent opens the properties page with that kind added to the found ones.
 */
export function FoundDealTags() {
  const navigate = useNavigate();
  const { data: counts } = useSidebarCounts();
  const adding = useAddingProperty();
  const tags = [['sale', 'למכירה', counts?.sellers, 'saleProperties'], ['rent', 'להשכרה', counts?.landlords, 'rentProperties'], ['found', 'נכסים שמצאתי', counts?.foundListings, 'foundProperties']] as const;
  return (
    <div data-sticky-labels role="toolbar" aria-label="סינון נכסים" className={`${adding ? 'hidden ' : ''}scrollbar-none sticky top-0 z-20 -mx-[15px] -mb-[10px] -mt-[10px] flex flex-nowrap items-center justify-center gap-1.5 overflow-x-auto bg-background px-[15px] py-2.5`}>
      <span data-view-toggle-slot className="flex shrink-0 empty:hidden" />
      {tags.map(([deal, label, n, entity]) => {
        const on = deal === 'found';
        const E = ENTITY_ICONS[entity];
        return <button key={deal} type="button" aria-pressed={on} onClick={() => { if (!on) navigate(`/clients/all?view=properties&deal=found,${deal}`); }} className={`inline-flex h-7 shrink-0 items-center gap-1 rounded-full border px-2.5 text-xs font-medium transition-colors ${on ? 'border-primary bg-primary text-primary-foreground' : 'border-border bg-background text-foreground hover:bg-muted'}`}><E.icon className={`h-3.5 w-3.5 ${on ? '' : E.color}`} aria-hidden /><span className="tabular-nums">{n ?? 0}</span> {label}</button>;
      })}
    </div>
  );
}
