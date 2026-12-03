import { useLayoutEffect, useRef, useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { Button } from '@/components/ui/button';

export function LeadDescription({ text }: { text:string }) {
  const ref = useRef<HTMLParagraphElement>(null);
  const [expanded,setExpanded] = useState(false);
  const [overflow,setOverflow] = useState(false);
  useLayoutEffect(() => {
    const node = ref.current;
    if (!node) return;
    const measure = () => { if (!expanded) setOverflow(node.scrollHeight > node.clientHeight + 1); };
    measure(); const observer = new ResizeObserver(measure); observer.observe(node);
    return () => observer.disconnect();
  }, [text,expanded]);
  return <div className="mx-auto mt-1 max-w-full text-center">
    <p ref={ref} className={`text-base leading-7 font-normal text-muted-foreground whitespace-pre-wrap break-words ${expanded ? '' : 'line-clamp-3'}`}>{text}</p>
    {(overflow || expanded) && <Button type="button" variant="ghost" size="icon" className="h-7 w-7" aria-label={expanded ? 'צמצום תיאור' : 'הרחבת תיאור'} aria-expanded={expanded} onClick={() => setExpanded(v => !v)}><ChevronDown className={`h-4 w-4 transition-transform ${expanded ? 'rotate-180' : ''}`} /></Button>}
  </div>;
}