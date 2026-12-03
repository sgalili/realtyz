import type { SVGProps } from 'react';
import { cn } from '@/lib/utils';

/** One shared, unfilled rectangular SMS outline for client cards and chat composers. */
export function SmsIcon({ className, ...props }: SVGProps<SVGSVGElement>) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={cn(className, 'text-[#0A84FF]')}
      aria-hidden="true"
      {...props}
    >
      <rect x="2" y="3.5" width="20" height="16" rx="2" />
      <path d="M7 19.5 5 22v-2.5" />
    </svg>
  );
}
