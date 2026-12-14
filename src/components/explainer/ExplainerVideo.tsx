import { useEffect, useRef, useState } from 'react';
import { Play } from 'lucide-react';

/** A short silent phone clip in a gold phone frame. Plays when visible; with reduced motion it waits for a tap. */
export function ExplainerVideo({ src, poster, label }: { src: string; poster?: string; label: string }) {
  const ref = useRef<HTMLVideoElement>(null);
  const reduced = typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  const [paused, setPaused] = useState(reduced);
  useEffect(() => {
    const video = ref.current;
    if (!video || reduced) return;
    const io = new IntersectionObserver(([entry]) => { if (entry.isIntersecting) void video.play().catch(() => setPaused(true)); else video.pause(); });
    io.observe(video);
    return () => io.disconnect();
  }, [src, reduced]);
  return (
    <div className="relative mx-auto aspect-[9/16] w-[150px] overflow-hidden rounded-[20px] border-2 border-brand-gold bg-black shadow-[0_10px_30px_rgba(0,0,0,.35)] sm:w-[180px]">
      <video ref={ref} src={src} poster={poster} muted playsInline loop preload="metadata" aria-label={label} className="h-full w-full object-cover" onPlay={() => setPaused(false)} />
      {paused && (
        <button type="button" onClick={() => void ref.current?.play()} className="absolute inset-0 flex items-center justify-center bg-black/30" aria-label={`הפעלת סרטון: ${label}`}>
          <span className="flex h-12 w-12 items-center justify-center rounded-full bg-white/90"><Play className="h-6 w-6 text-brand-navy" /></span>
        </button>
      )}
    </div>
  );
}
