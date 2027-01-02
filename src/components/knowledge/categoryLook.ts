import { Briefcase, GitCompareArrows, Landmark, Megaphone, Scale, Users } from 'lucide-react';
import type { KnowledgeCategoryKey } from '@/lib/site/knowledgeCategories';

/** One icon and color per knowledge topic, shared by the knowledge center and the help screen. */
export const CATEGORY_LOOK: Record<KnowledgeCategoryKey, { icon: typeof Users; color: string; short: string }> = {
  clients: { icon: Users, color: '#f97316', short: 'לקוחות ומכירה' },
  marketing: { icon: Megaphone, color: '#ff5fa8', short: 'שיווק נכסים' },
  legal: { icon: Scale, color: '#2563eb', short: 'חוזים ורגולציה' },
  finance: { icon: Landmark, color: '#16a34a', short: 'מיסוי ומימון' },
  office: { icon: Briefcase, color: '#7c3aed', short: 'ניהול המשרד' },
  compare: { icon: GitCompareArrows, color: '#06b6c4', short: 'השוואות' },
};
