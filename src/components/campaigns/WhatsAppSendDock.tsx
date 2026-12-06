import { useEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

/** Keep the command at the viewport bottom, aligned to the live composer bounds. */
export function WhatsAppSendDock({ children }: { children: ReactNode }) {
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
  return <div ref={anchor} aria-hidden="true">{bounds && createPortal(<div dir="rtl" className="whatsapp-campaign-glass wa-campaign-send-dock" style={bounds}>{children}</div>, document.body)}</div>;
}