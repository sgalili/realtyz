import { createFileRoute } from '@tanstack/react-router';
import { handleWaMonitorConversation } from '@/lib/waMonitorConversation.server';

export const Route = createFileRoute('/api/public/whatsapp-monitor/callback')({ server: { handlers: { POST: ({ request }) => handleWaMonitorConversation(request) } } });