import { createFileRoute } from '@tanstack/react-router';
import { ProtectedRoute } from '@/app/AppRoutes';
import { MonitoringIntervention } from '@/components/campaigns/MonitoringIntervention';

export const Route = createFileRoute('/monitoring')({
  head: () => ({ meta: [{ title: 'TORAFF | ניטור והתערבות בקבוצות' }, { name: 'description', content: 'חיפושים, התראות וטיפול מאושר בוואטסאפ ובפייסבוק.' }, { property: 'og:title', content: 'TORAFF | ניטור והתערבות בקבוצות' }, { property: 'og:description', content: 'ניטור וטיפול בפניות עם עצירה וחידוש בשליטתך.' }, { property: 'og:type', content: 'website' }, { name: 'twitter:card', content: 'summary' }] }),
  component: () => <ProtectedRoute><MonitoringIntervention /></ProtectedRoute>,
});