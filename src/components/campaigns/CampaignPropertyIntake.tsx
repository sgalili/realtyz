import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { ManualPropertyDialog } from '@/components/properties/ManualPropertyDialog';
import { AddPropertyDialog } from '@/components/properties/AddPropertyDialog';
import { Yad2FreeTextSearch } from '@/components/properties/Yad2FreeTextSearch';

/** Nested intake preserves the mounted campaign and its unsent content. */
export function CampaignPropertyIntake({ open, onOpenChange, onCreated }: { open: boolean; onOpenChange: (open: boolean) => void; onCreated: () => void }) {
  const [mode, setMode] = useState<'manual' | 'import' | 'search' | null>(null);
  const [url, setUrl] = useState('');
  const close = () => { setMode(null); setUrl(''); onOpenChange(false); };
  const complete = () => { close(); onCreated(); };
  return <>
    <Dialog open={open && (mode === null || mode === 'search')} onOpenChange={value => { if (!value) close(); }}>
      <DialogContent dir="rtl" className="max-h-[85dvh] overflow-y-auto">
        <DialogHeader><DialogTitle>הוספת נכס</DialogTitle><DialogDescription>נכס למכירה או להשכרה</DialogDescription></DialogHeader>
        {mode === 'search' ? <Yad2FreeTextSearch importing={false} onImport={value => { setUrl(value); setMode('import'); }} /> : <div className="grid gap-2">
          <Button type="button" variant="outline" onClick={() => setMode('import')}>יבוא מיד 2</Button>
          <Button type="button" variant="outline" onClick={() => setMode('manual')}>הזנה ידנית</Button>
          <Button type="button" variant="outline" onClick={() => setMode('search')}>חיפוש מילות מפתח ביד 2</Button>
        </div>}
      </DialogContent>
    </Dialog>
    {open && mode === 'manual' && <ManualPropertyDialog open onOpenChange={value => { if (!value) close(); }} onCreated={complete} />}
    {open && mode === 'import' && <AddPropertyDialog open initialText={url} autoHydrate={!!url} defaultSource="yad2" onOpenChange={value => { if (!value) close(); }} onCreated={complete} />}
  </>;
}