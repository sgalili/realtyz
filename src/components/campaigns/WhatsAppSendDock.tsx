import { useEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

/** Keep channel actions and Send on opposite sides of the live composer bounds. */
export function WhatsAppSendDock({ children, actions }: { children: ReactNode; actions?: ReactNode }) {
  const anchor = useRef<HTMLDivElement>(null);
  const [bounds, setBounds] = useState<{ left: number; width: number } | null>(null);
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
  return <div ref={anchor} aria-hidden="true">{bounds && createPortal(<div dir="rtl" className="whatsapp-campaign-glass wa-campaign-send-dock" style={bounds}><div className="flex shrink-0 items-center gap-2">{actions}</div><div className="shrink-0">{children}</div></div>, document.body)}</div>;
}
