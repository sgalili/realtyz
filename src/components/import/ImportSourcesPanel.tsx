import { useEffect, useRef, useState } from 'react';
import { ChevronDown, ClipboardPaste, Database, FileSpreadsheet, Send, Upload } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { cn } from '@/lib/utils';
import { WhatsAppIcon } from '@/components/properties/WhatsAppIcon';
import { useRitaWorkspaceIdentity } from '@/hooks/useRitaWorkspaceIdentity';
import { toast } from 'sonner';

/** The real estate CRMs brokers move from: their export file goes in through the Excel step. */
// The brokerage CRMs Israeli brokers use most (research, December 2026): Homely / Webtiv first.
export const COMPETITOR_CRMS = ['הומלי (וובטיב)', "ארצ'י (ARCH)", 'במבי (BMBY)', "מאצ'י", 'BrokerCRM', 'WEBOT', 'גוגל אנשי קשר', 'תוכנה אחרת'] as const;

export type ImportSource = 'whatsapp' | 'excel' | 'crm' | 'yad2' | 'paste' | 'other';
type Source = ImportSource;

/** The client import sources, in the same order everywhere (the hero's plus menu lists them too). */
export const CLIENT_IMPORT_SOURCES: { key: ImportSource; title: string }[] = [
  { key: 'whatsapp', title: 'אנשי קשר מהוואטסאפ האישי' },
  { key: 'excel', title: 'קובץ אקסל או CSV' },
  { key: 'crm', title: 'תוכנת CRM אחרת' },
  { key: 'paste', title: 'הדבקת רשימה' },
];

const GREEN = 'hsl(var(--success))';

/**
 * One import button for every empty list: a drop down of all sources under it, and the chosen source's steps inline
 * under that, never a popup or another page. Excel opens the page's own file picker, Yad2 the property publisher,
 * and paste, WhatsApp contacts and "other" go to Rita, who imports or passes the request on to the team.
 */
export function ImportSourcesPanel({ label, plural, properties = false, onPickFile, addButton, importFirst = false, openSource }: {
  /** Opens the list on this source (from the hero's plus menu); a new `n` reopens it. */
  openSource?: { key: ImportSource; n: number } | null;
  /** Properties: the import is the main green button on top, its sources open under it, and the manual add follows below. */
  importFirst?: boolean;
  label: string;
  /** The page's add button: it sits beside the import button, and the sources open full width under both. */
  addButton?: React.ReactNode;
  /** What is imported, for Rita's request: "שוכרים", "נכסים להשכרה". */
  plural: string;
  /** Property pages: Yad2 is offered and the CRM export holds properties. */
  properties?: boolean;
  /** Opens the page's own Excel or CSV picker. */
  onPickFile?: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [source, setSource] = useState<Source | null>(null);
  const [crm, setCrm] = useState<string | null>(null);
  const [text, setText] = useState('');
  const { scope } = useRitaWorkspaceIdentity();
  const rootRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!openSource) return;
    setOpen(true); setSource(openSource.key); setCrm(null); setText('');
    window.setTimeout(() => rootRef.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }), 60);
  }, [openSource?.n]); // eslint-disable-line react-hooks/exhaustive-deps

  const askRita = (message: string) => {
    window.dispatchEvent(new CustomEvent('open-ai-drawer', { detail: { expanded: false } }));
    // The chat listens once it is open: send on the next tick.
    window.setTimeout(() => window.dispatchEvent(new CustomEvent('rita:send', { detail: { text: message, scope } })), 150);
    toast.success('ריטה קיבלה את הבקשה');
    setText(''); setSource(null); setOpen(false);
  };

  const WHATSAPP = { key: 'whatsapp' as Source, title: 'אנשי קשר מהוואטסאפ האישי', icon: <span style={{ color: "#25D366" }}><WhatsAppIcon className="h-5 w-5" /></span> };
  const EXCEL = { key: 'excel' as Source, title: 'קובץ אקסל או CSV', icon: <FileSpreadsheet className="h-5 w-5" style={{ color: GREEN }} /> };
  const CRM = { key: 'crm' as Source, title: 'תוכנת CRM אחרת', icon: <Database className="h-5 w-5 text-[hsl(214_90%_48%)]" /> };
  const YAD2 = { key: 'yad2' as Source, title: 'יד 2', icon: <span className="flex h-5 w-5 items-center justify-center rounded bg-[#ff7100] text-[9px] font-black text-white">יד2</span> };
  const PASTE = { key: 'paste' as Source, title: 'הדבקת רשימה', icon: <ClipboardPaste className="h-5 w-5 text-[#ff5fa8]" /> };
  // Properties come automatically only from Yad2 or another CRM; clients from everything but Yad2.
  const sources: { key: Source; title: string; icon: React.ReactNode }[] = properties ? [YAD2, CRM] : [WHATSAPP, EXCEL, CRM, PASTE];

  const choose = (key: Source) => {
    setSource(key); setCrm(null); setText('');
    if (key === 'yad2') { window.dispatchEvent(new CustomEvent('public-publisher:open', { detail: { entry: 'yad2', yad2Only: true } })); setOpen(false); setSource(null); }
  };

  const fileButton = (title: string) => (
    <Button type="button" size="lg" className="h-11 w-full gap-2 text-base font-semibold" style={{ backgroundColor: GREEN, color: '#fff' }} onClick={() => { onPickFile?.(); }}>
      <Upload className="h-5 w-5" />{title}
    </Button>
  );

  return (
    <div ref={rootRef} className="w-full max-w-sm">
      <div className={cn('grid gap-2', addButton && !importFirst ? 'grid-cols-2' : 'grid-cols-1')}>
        {!importFirst && addButton}
        <Button type="button" size="lg" variant="outline" aria-expanded={open} className={cn('h-12 w-full gap-1.5 px-2 text-[17px] font-semibold', importFirst ? 'border-0' : 'border-success text-success hover:bg-success/10 hover:text-success')}
          style={importFirst ? { backgroundColor: GREEN, color: '#fff' } : undefined} onClick={() => { setOpen(v => !v); setSource(null); }}>
          <Upload className="h-5 w-5 shrink-0" />{label}<ChevronDown className={cn('h-4 w-4 shrink-0 transition-transform', open && 'rotate-180')} />
        </Button>
      </div>
      {open && (
        <div className="mt-2 overflow-hidden rounded-xl border border-border bg-card text-start shadow-sm animate-fade-in">
          {sources.map(s => (
            <div key={s.key} className="border-b border-border last:border-b-0">
              <button type="button" onClick={() => choose(s.key)} aria-expanded={source === s.key} className={cn('flex w-full items-center gap-3 px-3 py-2.5 text-[15px] hover:bg-muted/50', source === s.key && 'font-semibold')}>
                {s.icon}<span className="flex-1 text-start">{s.title}</span>
              </button>
              {source === s.key && (
                <div className="space-y-2.5 px-3 pb-3">
                  {s.key === 'whatsapp' && (
                    <Button type="button" size="lg" className="h-11 w-full gap-2 text-base font-semibold" style={{ backgroundColor: GREEN, color: '#fff' }} onClick={() => askRita(`ריטה, אני רוצה לייבא ${plural} מאנשי הקשר בוואטסאפ האישי שלי. תציגי לי את אנשי הקשר לבחירה.`)}>
                      <Send className="h-5 w-5" />בחירת אנשי קשר עם ריטה
                    </Button>
                  )}
                  {s.key === 'excel' && fileButton('בחירת קובץ')}
                  {s.key === 'crm' && (
                    <>
                      <div className="flex flex-wrap gap-1.5">
                        {COMPETITOR_CRMS.map(name => (
                          <button key={name} type="button" onClick={() => setCrm(name)} className={cn('rounded-full border px-2.5 py-1 text-[13px]', crm === name ? 'border-success bg-success/10 font-semibold text-success' : 'border-border')}>{name}</button>
                        ))}
                      </div>
                      {crm && <>
                        <p className="text-[13px] leading-5 text-muted-foreground">{crm === "תוכנה אחרת" ? "מייצאים מהתוכנה" : `מייצאים מתוכנת ${crm}`} קובץ אקסל או CSV ומעלים אותו כאן.</p>
                        {fileButton('העלאת הקובץ')}
                      </>}
                    </>
                  )}
                  {(s.key === 'paste' || s.key === 'other') && (
                    <>
                      <Textarea dir="rtl" autoFocus rows={s.key === 'paste' ? 5 : 3} value={text} onChange={e => setText(e.target.value)} placeholder={s.key === 'paste' ? 'שם וטלפון בכל שורה' : 'מאיפה לייבא?'} className="text-[15px]" />
                      <Button type="button" size="lg" disabled={!text.trim()} className="h-11 w-full gap-2 text-base font-semibold" style={{ backgroundColor: GREEN, color: '#fff' }} onClick={() => askRita(s.key === 'paste'
                        ? `ריטה, תייבאי בבקשה את ${plural} מהרשימה הזו:\n${text.trim()}`
                        : `ריטה, אני רוצה לייבא ${plural} ממקור אחר: ${text.trim()}. אם אין דרך אוטומטית, תעבירי את הבקשה לצוות TORAFF.`)}>
                        <Send className="h-5 w-5" />שליחה לריטה
                      </Button>
                    </>
                  )}
                </div>
              )}
            </div>
          ))}
        </div>
      )}
      {importFirst && addButton && <div className="mt-2.5">{addButton}</div>}
    </div>
  );
}
