import { createFileRoute } from '@tanstack/react-router';

export const Route = createFileRoute('/api/public/account-invitation/unsubscribe')({
  server: { handlers: {
    GET: async ({ request }) => {
      const { unsubscribeAccountInvitation } = await import('@/lib/adminEmailReinvitation.server');
      return unsubscribeAccountInvitation(request.url);
    },
    POST: async ({ request }) => {
      const { unsubscribeAccountInvitation } = await import('@/lib/adminEmailReinvitation.server');
      return unsubscribeAccountInvitation(request.url);
    },
  } },
});