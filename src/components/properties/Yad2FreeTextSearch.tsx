import { useEffect, useState } from 'react';
import { Loader2, Search, ImageOff } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { usePublicWorkspace } from '@/components/demo/PublicWorkspaceProvider';

/** Searches a broker might type, shown in turn inside the empty field. */
const EXAMPLES = [
  '4 חדרים בהרצליה עד 4 מיליון',
  'דירת גן ברעננה עם חצר',
  'פנטהאוז בתל אביב עם מרפסת שמש',
  '3 חדרים להשכרה בגבעתיים עד 7,000',
  'קוטג׳ בכפר סבא עם חניה כפולה',
  'דירה עם ממ״ד ומעלית בנתניה',
];

type Row = {
  source_url: string; external_id: string | null; title: string | null; price: number | null; rooms: number | null;
  city: string | null; neighborhood: string | null; address: string | null; house_number?: string | null;
  sqm: number | null; floor: number | null; photos?: string[]; owner_name: string | null;
  publisher?: Record<string, unknown>;
};

/** Free-text Yad2 search through the existing Bright Data scraper (yad2-unlocker, native AI search, preview only). */
export function Yad2FreeTextSearch({ onImport, importing, initialQuery = '' }: { onImport: (url: string) => void; importing: boolean; initialQuery?: string }) {
  const [query, setQuery] = useState(initialQuery);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [rows, setRows] = useState<Row[] | null>(null);
  const [picked, setPicked] = useState<string | null>(null);
  const demo = !!usePublicWorkspace();
  const [example, setExample] = useState(0);
  useEffect(() => { if (query) return; const t = window.setInterval(() => setExample(i => (i + 1) % EXAMPLES.length), 3000); return () => window.clearInterval(t); }, [query]);

  const run = async () => {
    const q = query.trim();
    if (q.length < 3 || busy || demo) return;
    setBusy(true); setError(''); setRows(null);
    try {
      const { data, error: err } = await supabase.functions.invoke('yad2-unlocker', { body: { query: q, ai_search: true, preview_only: true, limit: 20, pages: 1 } });
      if (err || data?.error) throw new Error(String(data?.detail || data?.error || 'החיפוש נכשל'));
      const list: Row[] = (Array.isArray(data?.results) ? data.results : []).filter((r: Row) => /\/realestate\/item\//i.test(String(r?.source_url ?? '')));
      const seen = new Set<string>();
      setRows(list.filter(r => { const k = String(r.external_id ?? r.source_url); if (seen.has(k)) return false; seen.add(k); return true; }));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'החיפוש נכשל, נסו שוב בעוד רגע');
    } finally { setBusy(false); }
  };

  // Text passed over from the link field searches right away.
  useEffect(() => { if (initialQuery.trim().length >= 3) void run(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const publisherName = (r: Row) => {
    const p = (r.publisher ?? {}) as Record<string, unknown>;
    return [r.owner_name, p['agency_name'] ?? p['agencyName'] ?? p['office_name']].filter(Boolean).map(String).filter((v, i, a) => a.indexOf(v) === i).join(' · ');
  };

  return (
    <div className="space-y-3" dir="rtl">
      <div className="relative">
        <Textarea singleLine dictation={false} emoji={false} aria-label="חיפוש חופשי ביד2" value={query} onChange={e => setQuery(e.target.value)} maxLength={300}
          onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); void run(); } }}
          placeholder="חיפוש חופשי ביד2" className="text-[16px]" />
        {!query && <span aria-hidden="true" key={example} className="pointer-events-none absolute inset-y-0 right-3 left-10 flex items-center truncate text-[15px] text-muted-foreground animate-in fade-in duration-500">לדוגמה: {EXAMPLES[example]}</span>}
      </div>
      {demo
        ? <p className="flex h-11 items-center justify-center rounded-md bg-muted text-base font-semibold text-muted-foreground">חיפוש ביד2 (לא פעיל בהדגמה)</p>
        : <Button type="button" className="h-11 w-full gap-2 bg-success text-base font-bold text-success-foreground hover:bg-success/90" disabled={busy || query.trim().length < 3} onClick={() => void run()}>
        {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Search className="h-4 w-4" />}{busy ? 'מחפש ביד2…' : 'חיפוש ביד2'}
      </Button>}
      {error && !demo && <p role="alert" className="text-sm text-destructive">{error}</p>}
      {rows && rows.length === 0 && <p className="text-sm text-muted-foreground">לא נמצאו מודעות מתאימות. נסו לנסח אחרת.</p>}
      {rows && rows.length > 0 && <ul className="max-h-[50dvh] space-y-2 overflow-y-auto">
        {rows.map(r => {
          const img = r.photos?.[0];
          const addr = [r.address, r.house_number].filter(Boolean).join(' ');
          const specs = [r.rooms != null && `${r.rooms} חד׳`, r.floor != null && `קומה ${r.floor}`, r.sqm != null && `${r.sqm} מ״ר`].filter(Boolean).join(' · ');
          const key = String(r.external_id ?? r.source_url);
          return <li key={key} className="grid grid-cols-[64px_minmax(0,1fr)] gap-3 rounded-md border p-2">
            {img ? <img src={img} alt="" loading="lazy" className="h-16 w-16 rounded object-cover" onError={e => { e.currentTarget.style.display = 'none'; }} />
              : <div className="flex h-16 w-16 items-center justify-center rounded bg-muted"><ImageOff className="h-5 w-5 text-muted-foreground" /></div>}
            <div className="min-w-0 space-y-0.5">
              <p className="truncate font-semibold">{addr || r.title || 'מודעה ביד2'}{r.city ? `, ${r.city}` : ''}</p>
              <p className="text-sm">{r.price ? `₪${Number(r.price).toLocaleString('he-IL')}` : 'מחיר לא צוין'}{specs ? ` · ${specs}` : ''}</p>
              {publisherName(r) && <p className="truncate text-xs text-muted-foreground">{publisherName(r)}</p>}
              <Button type="button" size="sm" className="mt-1 h-8" disabled={importing}
                onClick={() => { setPicked(key); onImport(r.source_url); }}>
                {importing && picked === key ? <Loader2 className="h-4 w-4 animate-spin" /> : null}הוסף לנכסים שלי
              </Button>
            </div>
          </li>;
        })}
      </ul>}
    </div>
  );
}
