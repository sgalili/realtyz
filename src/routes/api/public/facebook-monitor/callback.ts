import { createFileRoute } from '@tanstack/react-router';
import { handleMonitorCallback } from '@/lib/fbMonitor.server';
export const Route=createFileRoute('/api/public/facebook-monitor/callback')({server:{handlers:{POST:({request})=>handleMonitorCallback(request)}}});
