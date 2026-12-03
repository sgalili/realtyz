import type { SVGProps } from 'react';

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
      className={className}
      aria-hidden="true"
      {...props}
    >
      <rect x="2" y="3.5" width="20" height="16" rx="2" />
      <path d="M7 19.5 5 22v-2.5" />
    </svg>
  );
}
