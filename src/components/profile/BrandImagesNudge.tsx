import { useState } from 'react';
import { useLocation, useNavigate } from '@/lib/router-compat';
import { ImagePlus, X } from 'lucide-react';
import { usePublicWorkspace } from '@/components/demo/PublicWorkspaceProvider';
import { Button } from '@/components/ui/button';
import { brandNudgeSnoozed, brandNudgeText, snoozeBrandNudge, useBrandImages } from '@/hooks/useBrandImages';

/** A light, dismissible suggestion; it returns only after two weeks. */
export function BrandImagesNudge() {
  const navigate = useNavigate();
  const status = useBrandImages();
  const [hidden, setHidden] = useState(brandNudgeSnoozed);
  const s = status.data;
  // The demo workspace shows the product, not tasks for the visitor's own profile.
  // The router path inside the demo may be the inner one, so check the workspace and the real address too.
  const publicWorkspace = usePublicWorkspace();
  const path = useLocation().pathname;
  const inDemo = !!publicWorkspace || path.startsWith('/demo') || (typeof window !== 'undefined' && window.location.pathname.startsWith('/demo'));
  if (inDemo || hidden || !s || (!s.avatarMissing && !s.logoMissing)) return null;
  const copy = brandNudgeText(s);
  const later = () => { snoozeBrandNudge(); setHidden(true); };
  return <div dir="rtl" role="note" className="mx-1 mb-2 flex items-start gap-3 rounded-xl border border-primary/20 bg-primary/5 p-3 text-right">
    <ImagePlus className="mt-0.5 h-5 w-5 shrink-0 text-primary" aria-hidden />
    <div className="min-w-0 flex-1">
      <p className="text-sm font-semibold">{copy.title}</p>
      <p className="text-xs text-muted-foreground">{copy.body}</p>
      <div className="mt-2 flex gap-2">
        <Button type="button" size="sm" className="h-8" onClick={() => { later(); navigate('/profile'); }}>להוספה</Button>
        <Button type="button" size="sm" variant="ghost" className="h-8" onClick={later}>אחר כך</Button>
      </div>
    </div>
    <Button type="button" variant="ghost" size="icon" className="-m-1 h-7 w-7 shrink-0 text-muted-foreground" aria-label="סגירה" onClick={later}><X className="h-4 w-4" /></Button>
  </div>;
}
