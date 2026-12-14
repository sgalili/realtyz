import { useEffect, useRef, useState } from 'react';
import { Play, RotateCcw, X } from 'lucide-react';

/**
 * A short silent phone clip. Inside the card it is a small tile below the text; a tap opens it
 * full screen with an X. It plays once with a progress bar, then clearly shows that it ended
 * and offers to watch again, so the viewer never loses track of where the clip is.
 */
export function ExplainerVideo({ src, label, onOpenChange }: { src: string; label: string; onOpenChange?: (open: boolean) => void }) {
  const [open, setOpenState] = useState(false);
  const setOpen = (o: boolean) => { setOpenState(o); onOpenChange?.(o); };
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className="explainer-video-tile group" aria-label={`צפייה בסרטון: ${label}`}>
        <span className="relative block aspect-[9/16] w-full overflow-hidden rounded-[14px] bg-black">
          <video src={`${src}#t=0.05`} poster={src.replace(/\.(webm|mp4)$/, '.jpg')} muted playsInline preload="metadata" className="h-full w-full object-cover" aria-hidden tabIndex={-1} />
          <span className="absolute inset-0 flex items-center justify-center bg-black/15"><span className="explainer-play flex h-10 w-10 items-center justify-center rounded-full"><Play className="h-4 w-4 translate-x-[-1px] fill-current" /></span></span>
        </span>
      </button>
      {open && <FullScreenClip src={src} label={label} onClose={() => setOpen(false)} />}
    </>
  );
}

function FullScreenClip({ src, label, onClose }: { src: string; label: string; onClose: () => void }) {
  const ref = useRef<HTMLVideoElement>(null);
  const [progress, setProgress] = useState(0);
  const [ended, setEnded] = useState(false);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); onClose(); } };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [onClose]);
  const replay = () => { const v = ref.current; if (!v) return; v.currentTime = 0; setEnded(false); void v.play(); };
  return (
    <div className="fixed inset-0 z-[120] flex items-center justify-center bg-black/90 p-4" role="dialog" aria-modal="true" aria-label={label}>
      <button type="button" onClick={onClose} aria-label="סגירת הסרטון" className="absolute left-4 top-4 z-10 flex h-11 w-11 items-center justify-center rounded-full bg-white/15 text-white backdrop-blur hover:bg-white/25">
        <X className="h-6 w-6" />
      </button>
      <div className="explainer-clip-frame relative aspect-[9/16] h-[min(86dvh,760px)] max-w-full overflow-hidden rounded-[28px] bg-black">
        <video
          ref={ref}
          src={src}
          muted
          playsInline
          autoPlay
          className="h-full w-full object-contain"
          onTimeUpdate={(e) => { const v = e.currentTarget; if (v.duration) setProgress(v.currentTime / v.duration); }}
          onEnded={() => { setProgress(1); setEnded(true); }}
        />
        <div className="absolute inset-x-3 bottom-3 h-1.5 overflow-hidden rounded-full bg-white/20" aria-hidden>
          <div className="explainer-clip-progress h-full rounded-full" style={{ width: `${Math.round(progress * 100)}%` }} />
        </div>
        {ended && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-4 bg-black/70 text-white">
            <p className="font-game text-2xl font-extrabold">הסרטון הסתיים</p>
            <button type="button" onClick={replay} className="explainer-cta flex h-12 items-center gap-2 rounded-2xl px-6 font-game text-lg font-extrabold">
              <RotateCcw className="h-5 w-5" />צפייה שוב
            </button>
            <button type="button" onClick={onClose} className="text-base text-white/80 underline underline-offset-4">חזרה להסבר</button>
          </div>
        )}
      </div>
    </div>
  );
}
