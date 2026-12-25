import { createFileRoute } from '@tanstack/react-router';
import { handleDailyBuyerScans } from '@/lib/buyerSearch.functions';
export const Route = createFileRoute('/api/public/buyer-search/daily')({
  server:{ handlers:{ POST:({ request }) => handleDailyBuyerScans(request) } },
});
