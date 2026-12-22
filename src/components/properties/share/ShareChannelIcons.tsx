/** Gmail's envelope mark, in its own colors: the email channel everywhere a share is offered. */
export function GmailIcon({ className }: { className?: string }) {
  return <svg viewBox="0 0 48 48" aria-hidden="true" className={className}>
    <path fill="#4caf50" d="M45 16.2l-5 2.75-5 4.75V40h7a3 3 0 0 0 3-3V16.2z" />
    <path fill="#1e88e5" d="M3 16.2l3.6 1.7L13 23.7V40H6a3 3 0 0 1-3-3V16.2z" />
    <path fill="#e53935" d="M35 11.2L24 19.45 13 11.2 12 17l1 6.7 11 8.25 11-8.25 1-6.7z" />
    <path fill="#c62828" d="M3 12.3v3.9l10 7.5V11.2L9.88 8.86A4.2 4.2 0 0 0 3 12.3z" />
    <path fill="#fbc02d" d="M45 12.3v3.9l-10 7.5V11.2l3.12-2.34A4.2 4.2 0 0 1 45 12.3z" />
  </svg>;
}
