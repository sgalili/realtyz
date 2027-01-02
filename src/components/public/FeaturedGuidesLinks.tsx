import { BookOpen, ArrowLeft } from 'lucide-react';
import { Link } from '@/lib/router-compat';
import { FEATURED_GUIDES, featuredPath, type FeaturedGuide } from '@/lib/site/featuredGuides';

/** Plain links to the strongest guides, plus the way into the whole library and the calculators. */
export function FeaturedGuidesLinks({ guides = FEATURED_GUIDES, more = true }: { guides?: FeaturedGuide[]; more?: boolean }) {
  return <div className="space-y-2">
    <ul className="grid gap-1 sm:grid-cols-2">
      {guides.map(g => <li key={g.slug}><Link to={featuredPath(g)} className="flex items-start gap-2 rounded-lg px-2 py-1.5 text-[15px] leading-6 hover:bg-muted">
        <BookOpen className="mt-1 h-4 w-4 shrink-0" style={{ color: '#06b6c4' }} aria-hidden />{g.title}
      </Link></li>)}
    </ul>
    {more && <div className="flex flex-wrap gap-x-5 gap-y-1 px-2">
      <Link to="/guides" className="inline-flex items-center gap-1 text-base font-semibold text-primary hover:underline">לכל המדריכים<ArrowLeft className="h-4 w-4" aria-hidden /></Link>
      <Link to="/tools" className="inline-flex items-center gap-1 text-base font-semibold text-primary hover:underline">למחשבונים<ArrowLeft className="h-4 w-4" aria-hidden /></Link>
    </div>}
  </div>;
}
