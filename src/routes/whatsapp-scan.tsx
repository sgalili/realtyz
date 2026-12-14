import { createFileRoute } from '@tanstack/react-router';
import { ProtectedRoute } from '@/app/AppRoutes';
import { BulkLeadWhatsAppScan } from '@/components/leads/BulkLeadWhatsAppScan';

export const Route = createFileRoute('/whatsapp-scan')({
  head: () => ({ meta: [{ title: 'TORAFF | סריקת וואטסאפ ללידים' }] }),
  component: () => <ProtectedRoute><BulkLeadWhatsAppScan /></ProtectedRoute>,
});
