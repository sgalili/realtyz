import type * as React from 'react';
import { useQuery } from '@tanstack/react-query';
import { useSearchParams } from '@/lib/router-compat';
import { supabase } from '@/integrations/supabase/client';
import { useUserRole } from '@/hooks/useUserRole';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { ADMIN_SECTIONS, adminSectionLabel } from '@/lib/superAdminSections';
import { adminSectionFromParams, saveSuperAdminViewState } from '@/lib/superAdminViewState';

// The blue page hero carries the Super Admin section switcher in place of the
// static title, so the page body reads the same ?section= value it writes.
export function SuperAdminSectionSelect({ hideChevron = false, start }: { hideChevron?: boolean; start?: React.ReactNode } = {}) {
  const [params, setParams] = useSearchParams();
  const { isSuperAdmin } = useUserRole();
  const section = adminSectionFromParams(params.get('section'));

  // Shares the connections view's query key, so react-query keeps one fetch.
  const { data } = useQuery({
    queryKey: ['admin-connection-health'],
    enabled: isSuperAdmin,
    refetchInterval: 60_000,
    queryFn: async () => {
      const { data } = await supabase
        .from('admin_leads')
        .select('id')
        .eq('lead_type', 'connection_health')
        .neq('status', 'resolved')
        .order('created_at', { ascending: false })
        .limit(100);
      return (data ?? []) as Array<{ id: string }>;
    },
  });
  const openAlerts = data?.length ?? 0;

  const choose = (value: string) => {
    saveSuperAdminViewState({ section: adminSectionFromParams(value) });
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        next.set('section', value);
        return next;
      },
      { replace: true },
    );
  };

  return (
    <div className="pointer-events-auto relative w-[min(72vw,300px)]">
      {start && <span className="absolute right-1 top-1/2 z-10 -translate-y-1/2">{start}</span>}
      <Select value={section} onValueChange={choose}>
        <SelectTrigger
          aria-label="אזור ניהול"
          className={`h-10 w-full border-white/35 bg-white/15 text-[17px] font-semibold text-white shadow-none hover:bg-white/25 focus:ring-white/40 [&_svg]:text-white [&>span]:flex [&>span]:flex-1 [&>span]:justify-center [&>span]:ps-4 [&_svg]:h-5 [&_svg]:w-5${hideChevron ? ' [&>svg:last-child]:invisible' : ''}`}
        >
          <SelectValue />
        </SelectTrigger>
        <SelectContent side="bottom" avoidCollisions={false} collisionPadding={8} className="max-h-[calc(var(--radix-select-content-available-height)_-_8px)]">
          {ADMIN_SECTIONS.map((item) => (
            <SelectItem key={item.value} value={item.value}>
              <span className="flex items-center gap-2">
                <item.icon className="h-4 w-4 shrink-0 text-primary" />
                {adminSectionLabel(item.value, openAlerts)}
              </span>
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}

export default SuperAdminSectionSelect;
