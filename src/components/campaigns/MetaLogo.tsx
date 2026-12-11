/** Meta brand mark for the official WhatsApp source card. */
export function MetaLogo({ className }: { className?: string }) {
  return <svg viewBox="-1 2.5 38 19" preserveAspectRatio="xMidYMid meet" className={`block shrink-0 ${className ?? ''}`} role="img" aria-label="Meta"><defs><linearGradient id="meta-logo-gradient" x1="0" x2="1" y1="0" y2="0"><stop offset="0" stopColor="#0064e1" /><stop offset="1" stopColor="#0082fb" /></linearGradient></defs><path fill="none" stroke="url(#meta-logo-gradient)" strokeWidth="3.6" strokeLinecap="round" d="M3 17c0-6 2.6-11 6-11 4.5 0 8 11 12 11 2.2 0 3.6-1.6 3.6-1.6M33 17c0-6-2.6-11-6-11-4.5 0-8 11-12 11-2.2 0-3.6-1.6-3.6-1.6" /></svg>;
}
