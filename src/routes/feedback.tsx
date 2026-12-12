import { createFileRoute } from '@tanstack/react-router';
import { FeedbackPage } from '@/components/sidebar/FeedbackPage';
import { PublicProfileShell } from '@/components/public/PublicProfileShell';

export const Route=createFileRoute('/feedback')({
  head:()=>({meta:[{title:'פידבק ותמיכה | TORAFF'},{name:'description',content:'שליחת משוב, תקלות ובקשות פיתוח ב TORAFF עם קבצים והיסטוריית פידבקים.'},{property:'og:title',content:'פידבק ותמיכה | TORAFF'},{property:'og:description',content:'משוב, קבצים והיסטוריית פידבקים ב TORAFF.'},{property:'og:type',content:'website'},{name:'twitter:card',content:'summary'}]}),
  component:()=> <PublicProfileShell hero><FeedbackPage/></PublicProfileShell>,
});