import { Shield, ShieldCheck, ShieldX, Venus, NotebookPen } from 'lucide-react';
import { FaWhatsapp } from 'react-icons/fa';
import type { PendingBrokerFilter } from '@/lib/pendingBrokerFilters';

export function PendingBrokerFilterIcon({ filter }: { filter: Exclude<PendingBrokerFilter, 'all'> }) {
  const size = 'me-2 h-4 w-4 shrink-0';
  if (filter === 'unverified') return <ShieldX className={`${size} text-destructive`} />;
  if (filter === 'verified') return <ShieldCheck className={`${size} fill-none text-success`} />;
  if (filter === 'failed') return <Shield className={`${size} text-registry-unmatched`} />;
  if (filter === 'gender') return <Venus className={`${size} text-gender-female`} />;
  if (filter === 'note') return <NotebookPen className={size} />;
  return <span aria-hidden="true" className={`relative ${size} text-lead-whatsapp`}>
    {filter === 'found' ? <FaWhatsapp className="h-4 w-4" /> : <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className="h-4 w-4">
      <path d="M21 11.5a9 9 0 0 1-13.5 7.8L3 21l1.7-4.5A9 9 0 1 1 21 11.5Z" />
      {filter === 'waiting' ? <path d="M12 7v5l3 2" /> : <path d="m3 3 18 18" />}
    </svg>}
  </span>;
}