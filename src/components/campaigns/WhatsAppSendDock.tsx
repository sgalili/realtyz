import { useEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Button } from '@/components/ui/button';
import { BottomActionSheet } from '@/components/ui/bottom-action-sheet';
import { Clock, Settings } from 'lucide-react';

/** Fixed composer footer: optional settings panel, one summary line, then Send opposite the settings gear. */
export function WhatsAppSendDock({ children, summary, settings, settingsEnabled, beforeSettings, settingsSheet = false, settingsTitle = 'הגדרות שליחה', settingsIcon = 'clock', settingsOpenRequest = 0 }: { settingsIcon?: 'clock' | 'gear'; beforeSettings?: ReactNode; children: ReactNode; summary?: ReactNode; settings?: ReactNode; settingsEnabled?: boolean; settingsSheet?: boolean; settingsTitle?: string; settingsOpenRequest?: number }) {
  const anchor = useRef<HTMLDivElement>(null);
  const dock = useRef<HTMLDivElement>(null);
  const [dockHeight, setDockHeight] = useState(80);
  const [bounds, setBounds] = useState<{ left: number; width: number } | null>(null);
  const [open, setOpen] = useState(false);
  useEffect(() => { if (settingsOpenRequest > 0) setOpen(true); }, [settingsOpenRequest]);
  useEffect(() => {
    const element = anchor.current;
    if (!element) return;
    const measure = () => {
      const rect = element.getBoundingClientRect();
      setBounds({ left: rect.left, width: rect.width });
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    window.addEventListener('resize', measure);
    document.addEventListener('scroll', measure, true);
    return () => { observer.disconnect(); window.removeEventListener('resize', measure); document.removeEventListener('scroll', measure, true); };
  }, []);
  useEffect(() => {
    const element = dock.current;
    if (!element) return;
    const measure = () => setDockHeight(element.getBoundingClientRect().height);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, [bounds !== null]);
  return <div ref={anchor} style={{ minHeight: dockHeight }} aria-hidden="true">{bounds && createPortal(<div ref={dock} dir="rtl" className="whatsapp-campaign-glass wa-campaign-send-dock" style={bounds}>
    {settings && !settingsSheet && <div className={`grid transition-[grid-template-rows,opacity] duration-200 ease-out ${open ? 'grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0'}`} aria-hidden={!open}><div className="min-h-0 overflow-hidden"><div className="max-h-[50dvh] overflow-y-auto pb-2">{settings}</div></div></div>}
    {settings && settingsSheet && <BottomActionSheet open={open} onOpenChange={setOpen} title={settingsTitle}>{settings}</BottomActionSheet>}
    {summary}
    <div className="flex items-center justify-between gap-2">
      <div className="order-last shrink-0">{children}</div>
      <div className="flex items-center gap-1">{beforeSettings}{settings && <Button type="button" variant="ghost" size="icon" className="wa-settings-trigger relative h-10 w-10 shrink-0 p-0 text-foreground" aria-label={settingsTitle} aria-expanded={open} onClick={() => setOpen(value => !value)}>
        {settingsIcon === 'gear' ? <Settings className="h-6 w-6" /> : <Clock className="h-6 w-6" />}
        <span aria-hidden className={`absolute rounded-full ${settingsIcon === 'gear' ? 'right-1.5 top-1.5 h-1.5 w-1.5' : 'right-1 top-1 h-2.5 w-2.5 ring-2 ring-background'} ${settingsEnabled ? 'bg-success' : 'bg-muted-foreground/50'}`} />
      </Button>}</div>
    </div>
  </div>, document.body)}</div>;
}
