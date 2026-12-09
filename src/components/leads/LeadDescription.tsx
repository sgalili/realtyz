import { useLayoutEffect, useRef, useState } from 'react';
import { ChevronDown } from 'lucide-react';

export function LeadDescription({ text }: { text: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  const [expanded, setExpanded] = useState(false);
  const [overflow, setOverflow] = useState(false);
  const [fullHeight, setFullHeight] = useState(84);

  useLayoutEffect(() => {
    const node = ref.current;
    if (!node) return;
    const measure = () => {
      setFullHeight(node.scrollHeight);
      if (!expanded) setOverflow(node.scrollHeight > node.clientHeight + 1);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    return () => observer.disconnect();
  }, [text, expanded]);

  return (
    <div className="mx-auto mt-1 max-w-full text-center">
      <button
        type="button"
        className="w-full rounded-sm px-1 text-center outline-offset-4 transition-colors duration-200 motion-reduce:transition-none"
        aria-label={expanded ? 'כיווץ תיאור הלקוח' : 'הרחבת תיאור הלקוח'}
        aria-expanded={expanded}
        onClick={() => setExpanded((value) => !value)}
      >
        <span
          ref={ref}
          className={`block overflow-hidden whitespace-pre-wrap break-words text-base font-normal leading-7 text-muted-foreground transition-[max-height] duration-300 ease-in-out motion-reduce:transition-none ${expanded ? '' : 'line-clamp-3'}`}
          style={{ maxHeight: expanded ? `${fullHeight}px` : '5.25rem' }}
        >
          {text}
        </span>
        {(overflow || expanded) && (
          <ChevronDown
            aria-hidden="true"
            className={`mx-auto mt-1 h-4 w-4 text-muted-foreground transition-transform motion-reduce:transition-none ${expanded ? 'rotate-180' : ''}`}
          />
        )}
      </button>
    </div>
  );
}
