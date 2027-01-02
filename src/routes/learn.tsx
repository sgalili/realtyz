import { createFileRoute } from '@tanstack/react-router';
import { appRouteHead } from '@/lib/appRouteHead';
import { PublicProfileShell } from '@/components/public/PublicProfileShell';
import { KnowledgeCenter } from '@/components/knowledge/KnowledgeCenter';

// The knowledge center inside the app, opened from the red question mark. The public copy for search engines is /guides.
export const Route = createFileRoute('/learn')({
  validateSearch: (s: Record<string, unknown>): { cat?: string } => (typeof s.cat === 'string' ? { cat: s.cat } : {}),
  head: () => appRouteHead('מרכז הידע'),
  component: LearnPage,
});

function LearnPage() {
  const { cat } = Route.useSearch();
  return (
    <PublicProfileShell hero>
      <main dir="rtl" className="mx-auto max-w-3xl px-4 pb-10 pt-4"><KnowledgeCenter key={cat ?? 'all'} initial={cat} /></main>
    </PublicProfileShell>
  );
}
