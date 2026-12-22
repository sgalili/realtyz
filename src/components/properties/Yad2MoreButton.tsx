import { useQuery } from '@tanstack/react-query';
import { Plus } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { hasMoreOnYad2, importRatioLabel } from '@/lib/importRatio';

/** Always shown under My Properties: opens the add property panel on the Yad2 link; adds the imported/total ratio when Yad2 holds more ads. */
export function Yad2MoreButton({ ownerId }: { ownerId: string | null | undefined }) {
  const { data } = useQuery({
    queryKey: ['yad2-import-gap', ownerId],
    enabled: !!ownerId,
    queryFn: async () => {
      const { data, error } = await supabase.rpc('my_yad2_import_gap', { _owner: ownerId as string });
      if (error) throw error;
      return (data ?? null) as { imported?: number; total?: number | null } | null;
    },
  });
  const more = !!data && hasMoreOnYad2(data.imported, data.total);
  const dispatch = (action: 'manual' | 'yad2' | 'import') => window.dispatchEvent(new CustomEvent('properties:add', { detail: { action } }));
  return <div data-yad2-more className="flex justify-center pt-4 pb-[calc(var(--app-footer-space,3rem)+1rem)]">
    <Button onClick={() => dispatch('yad2')} className="h-12 gap-2 rounded-md bg-success px-6 text-base font-semibold text-success-foreground shadow-none hover:bg-success/90"><Plus className="h-5 w-5" strokeWidth={2.5} />הוסף נכסים{more && data ? <span dir="ltr" className="tabular-nums opacity-80">{importRatioLabel(data.imported, data.total)}</span> : null}</Button>
  </div>;
}
