import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Copy, ExternalLink, Loader2, MousePointerClick } from 'lucide-react';
import { toast } from 'sonner';
import { supabase } from '@/integrations/supabase/client';
import type { UnifiedResult } from '@/lib/propertySearch';
import { mintShareUrlForResult } from '@/lib/propertyShare';
import { withShareUtm } from '@/lib/shareTracking';
import { shortShareLink } from '@/lib/shortShareLink';

const when = (iso: string) => new Date(iso).toLocaleString('he-IL', { day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit' });

/**
 * The link itself, short and tracked, with copy and open buttons. Once someone clicks it,
 * a small line follows it: how many clicks, when the first and the last were, and who signed in after.
 */
export function ShareLinkPanel({ result }: { result: UnifiedResult }) {
  const [link, setLink] = useState<{ url: string; code: string | null } | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const words = ['נכס', result.city].filter(Boolean).join(' ');
        const made = await shortShareLink(withShareUtm(await mintShareUrlForResult(result), 'copy'), words);
        if (!cancelled) setLink(made);
      } catch { if (!cancelled) setError('לא ניתן להכין את הקישור. נסו שוב.'); }
    })();
    return () => { cancelled = true; };
  }, [result.localId, result.key]);
  const { data: stats } = useQuery({
    queryKey: ['my-short-link-stats', link?.code],
    enabled: !!link?.code,
    refetchInterval: 30_000,
    queryFn: async () => {
      const { data, error: e } = await (supabase as any).rpc('my_short_link_stats', { _code: link!.code });
      if (e) return null;
      return ((data ?? [])[0] ?? null) as { clicks: number; first_click: string | null; last_click: string | null; signed_in: number } | null;
    },
  });
  const copy = async () => {
    if (!link) return;
    try { await navigator.clipboard.writeText(link.url); toast.success('הקישור הועתק'); } catch { toast.error('ההעתקה נכשלה'); }
  };
  if (error) return <p role="alert" className="text-sm text-destructive">{error}</p>;
  if (!link) return <p role="status" className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" />מכינה קישור קצר…</p>;
  const clicks = Number(stats?.clicks ?? 0);
  return <div className="space-y-2">
    <div className="flex items-center gap-1 rounded-xl border border-border bg-muted/40 p-1">
      <button type="button" aria-label="העתקת הקישור" title="העתקה" onClick={() => void copy()} className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-foreground hover:bg-background"><Copy className="h-5 w-5" /></button>
      <span dir="ltr" className="min-w-0 flex-1 truncate text-center text-sm font-semibold">{link.url.replace(/^https:\/\//, '')}</span>
      <a href={link.url} target="_blank" rel="noopener noreferrer" aria-label="צפייה בקישור בלשונית חדשה" title="פתיחה בלשונית חדשה" className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-foreground hover:bg-background"><ExternalLink className="h-5 w-5" /></a>
    </div>
    {/* Following starts only from the first click. */}
    {clicks > 0 && stats && <p className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-muted-foreground">
      <MousePointerClick className="h-3.5 w-3.5 text-success" />
      <span className="font-semibold text-foreground">{clicks === 1 ? 'לחיצה אחת' : `${clicks.toLocaleString('he-IL')} לחיצות`}</span>
      {stats.first_click && <span>ראשונה {when(stats.first_click)}</span>}
      {clicks > 1 && stats.last_click && <span>אחרונה {when(stats.last_click)}</span>}
      {Number(stats.signed_in) > 0 && <span>{Number(stats.signed_in) === 1 ? 'נרשם אחד' : `${stats.signed_in} נרשמו`}</span>}
    </p>}
  </div>;
}
