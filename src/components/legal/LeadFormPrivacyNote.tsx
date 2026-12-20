/** One line under a public lead form: who gets the details, why, and where the privacy policy is. No checkbox, no extra screen. */
export function LeadFormPrivacyNote({ className = '' }: { className?: string }) {
  return <p className={`text-center text-[11px] leading-5 text-muted-foreground ${className}`}>
    הפרטים יועברו למפרסם הנכס רק כדי שיחזור אליכם בעניין הנכס. <a href="/privacy-policy" target="_blank" rel="noopener" className="underline underline-offset-2">מדיניות הפרטיות</a>
  </p>;
}
