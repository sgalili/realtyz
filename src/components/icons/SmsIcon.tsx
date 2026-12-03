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
      className={`text-[hsl(var(--page-hero-bg))] ${className ?? ''}`}
      aria-hidden="true"
      {...props}
    >
      <rect x="2" y="3.5" width="20" height="16" rx="2" />
      <path d="M7 19.5 5 22v-2.5" />
      <path d="M7.6 8.7H6.1c-1.25 0-1.25 1.8 0 1.8h1.15c1.25 0 1.25 1.8 0 1.8H5.7" />
      <path d="M9.7 12.3V8.7l1.35 1.9 1.35-1.9v3.6" />
      <path d="M18.1 8.7h-1.5c-1.25 0-1.25 1.8 0 1.8h1.15c1.25 0 1.25 1.8 0 1.8h-1.9" />
    </svg>
  );
}
