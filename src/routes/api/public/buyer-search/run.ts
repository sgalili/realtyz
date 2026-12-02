import { createFileRoute } from '@tanstack/react-router';
import { handleBuyerSearchRequest } from '@/lib/buyerSearch.functions';
export const Route = createFileRoute('/api/public/buyer-search/run')({
  server:{ handlers:{ POST:({ request }) => handleBuyerSearchRequest(request) } },
});