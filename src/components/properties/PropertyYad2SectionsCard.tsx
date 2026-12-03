import { Table } from '@/components/ui/table';
import { useEffect, useRef, useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import { toast } from 'sonner';
import {
  ResponsiveContainer, LineChart, Line, XAxis, YAxis, Tooltip, CartesianGrid,
} from 'recharts';
import {
  Building2, Car, Footprints, GraduationCap, Handshake, TrendingUp,
} from 'lucide-react';

export type Yad2SoldDeal = {
  address: string | null; date: string | null; price: number | null;
  rooms: number | null; sqm: number | null; floor: number | null; year_built: number | null;
};
export type Yad2PricePoint = { date: string | null; price: number | null; label?: string };
export type Yad2School = {
  name: string | null; type: string | null; grades: string | null;
  address: string | null; distance: string | null; supervision: string | null;
  walking_distance?: string | null; driving_distance?: string | null;
};
export type Yad2Sections = {
  sold_deals?: Yad2SoldDeal[];
  valuation_history?: Yad2PricePoint[];
  schools?: Yad2School[];
  fetched_at?: string;
};

const shekel = (v: number | null | undefined) =>
  v == null ? '—' : `₪${Number(v).toLocaleString('he-IL')}`;

const cleanDate = (value: string | null | undefined) => {
  const match = String(value ?? '').match(/^(\d{4})-(\d{2})-(\d{2})/);
  return match ? `${match[3]}/${match[2]}/${match[1]}` : (value ?? '—');
};

function SectionShell({
  icon: Icon, title, count, children,
}: { icon: typeof Building2; title: string; count?: number; children: React.ReactNode }) {
  return (
    <section className="space-y-3">
      {/* Title sized 5px below the previous text-2xl (24px) heading. */}
      <h2 className="inline-flex items-center gap-2 text-[19px] font-bold text-foreground">
        <Icon className="h-5 w-5 text-primary" /> {title}
        {count ? <Badge variant="outline" className="text-sm">{count}</Badge> : null}
      </h2>
      {children}
    </section>
  );
}


/**
 * Secondary Yad2 item-page sections: sold deals nearby, valuation history,
 * and education institutions. Data is imported by `yad2-page-sections`
 * and cached on the listing, so the card renders instantly on repeat visits.
 */
export function PropertyYad2SectionsCard({
  listingId,
  sourceUrl,
  sections,
  propertyAddress,
}: {
  listingId: string;
  sourceUrl?: string | null;
  sections?: Yad2Sections | null;
  propertyAddress?: string | null;
}) {
  const qc = useQueryClient();
  const [live, setLive] = useState<Yad2Sections | null>(null);
  const data = live ?? sections ?? null;
  const isYad2 = !!sourceUrl && /yad2\.co\.il/.test(sourceUrl);

  const sync = useMutation({
    mutationFn: async () => {
      const { data: res, error } = await supabase.functions.invoke('yad2-page-sections', {
        body: { listing_id: listingId, url: sourceUrl, property_address: propertyAddress },
      });
      if (error) throw error;
      if (res?.error) throw new Error(String(res.detail ?? res.error));
      if (res?.skipped) return null as unknown as Yad2Sections;
      return res?.sections as Yad2Sections;
    },
    onSuccess: (res) => {
      setLive(res ?? null);
      void qc.invalidateQueries({ queryKey: ['property-detail', listingId] });
    },
    // Silent background import — no red banners, no user action required.
    onError: () => { /* keep the page quiet; data simply stays as-is */ },
  });

  // Education institutions (and the rest of the Yad2 page sections) are
  // MANDATORY: import them automatically, once per mount, whenever they are
  // still missing for a Yad2-sourced listing.
  const autoRan = useRef(false);
  const hasSections = !!(sections?.schools?.length || sections?.sold_deals?.length || sections?.valuation_history?.length);
  useEffect(() => {
    if (autoRan.current || !isYad2 || hasSections || sync.isPending) return;
    autoRan.current = true;
    sync.mutate();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isYad2, hasSections]);

  if (!isYad2 && !data) return null;

  const deals = data?.sold_deals ?? [];
  const history = (data?.valuation_history ?? []).filter((p) => p?.price != null);
  const schools = data?.schools ?? [];


  const chart = history.map((p, i) => ({ name: cleanDate(p.date || p.label) || `#${i + 1}`, price: Number(p.price) }));

  return (
    <Card className="space-y-8 p-4 sm:p-6" dir="rtl">
      {sync.isPending && !data && (
        <div className="grid gap-4 sm:grid-cols-3">
          {Array.from({ length: 6 }).map((_, i) => <Skeleton key={i} className="h-40 rounded-xl" />)}
        </div>
      )}



      {chart.length > 1 && (
        <SectionShell icon={TrendingUp} title="היסטוריית שווי הנכס">
          <div className="h-56 w-full" dir="ltr">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={chart} margin={{ top: 8, right: 12, bottom: 4, left: 4 }}>
                <CartesianGrid strokeDasharray="3 3" className="stroke-border" />
                <XAxis dataKey="name" tick={{ fontSize: 13 }} />
                <YAxis tick={{ fontSize: 13 }} width={86} tickFormatter={(v) => `₪${Number(v).toLocaleString()}`} />
                <Tooltip formatter={(v) => `₪${Number(v).toLocaleString()}`} />
                <Line type="monotone" dataKey="price" stroke="hsl(var(--primary))" strokeWidth={2} dot />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </SectionShell>
      )}

      {deals.length > 0 && (
        <SectionShell icon={Handshake} title="עסקאות אחרונות שנמכרו באזור" count={deals.length}>
          <div className="overflow-x-auto">
            <Table className="w-full text-lg">
              <thead>
                <tr className="border-b text-right text-base text-muted-foreground">
                  <th className="py-2 pe-2">תאריך</th>
                  <th className="py-2">כתובת</th>
                  <th className="py-2">חדרים</th>
                  <th className="py-2">מ״ר</th>
                  <th className="py-2">קומה</th>
                  <th className="py-2">שנת בנייה</th>
                  <th className="py-2 text-left">מחיר</th>
                </tr>
              </thead>
              <tbody>
                {deals.map((d, i) => (
                  <tr key={i} className="border-b last:border-0">
                    <td className="whitespace-nowrap py-2 pe-2">{cleanDate(d.date)}</td>
                    <td className="py-2">{d.address ?? '—'}</td>
                    <td className="py-2">{d.rooms ?? '—'}</td>
                    <td className="py-2">{d.sqm ?? '—'}</td>
                    <td className="py-2">{d.floor ?? '—'}</td>
                    <td className="py-2">{d.year_built ?? '—'}</td>
                    <td className="py-2 text-left font-medium tabular-nums">{shekel(d.price)}</td>
                  </tr>
                ))}
              </tbody>
            </Table>
          </div>
        </SectionShell>
      )}

      {schools.length > 0 && (
        <SectionShell icon={GraduationCap} title="מוסדות חינוך באזור" count={schools.length}>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3" dir="rtl">
            {schools.map((s, i) => (
              <Card key={`${s.name ?? 'school'}-${i}`} className="min-w-0 p-4">
                <div className="flex min-w-0 items-center justify-between gap-3">
                  <p className="min-w-0 flex-1 truncate text-lg font-semibold" title={s.name ?? ''}>{s.name}</p>
                  <div className="flex shrink-0 items-center gap-1.5 whitespace-nowrap">
                    {s.type && <Badge variant="secondary" className="text-sm">{s.type}</Badge>}
                    {s.grades && <Badge variant="outline" className="text-sm">{s.grades}</Badge>}
                    {s.supervision && <Badge variant="outline" className="text-sm">{s.supervision}</Badge>}
                  </div>
                </div>
                {s.address && <p className="mt-0.5 text-base text-muted-foreground line-clamp-1" title={s.address}>{s.address}</p>}
                <div className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-muted-foreground">
                  {(s.walking_distance || s.distance) && (
                    <span className="inline-flex items-center gap-1"><Footprints className="h-4 w-4" /> הליכה: {s.walking_distance || s.distance}</span>
                  )}
                  {s.driving_distance && (
                    <span className="inline-flex items-center gap-1"><Car className="h-4 w-4" /> נסיעה: {s.driving_distance}</span>
                  )}
                </div>
              </Card>
            ))}
          </div>
        </SectionShell>
      )}

    </Card>
  );
}

export default PropertyYad2SectionsCard;
