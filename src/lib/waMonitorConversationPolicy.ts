export function waMonitorConversationEnded(text: string): boolean {
  const normalized = text.replace(/[.!?״"'\s]+/g, ' ').trim();
  return /^(?:להתראות|ביי|תודה להתראות|תודה ביי|סיימנו|אפשר לסיים|סיים את השיחה|סיימי את השיחה|אל תשלחי יותר|אל תשלח יותר|לא לפנות אליי|לא מעוניין|לא מעוניינת|תפסיקי|תפסיק|הסר אותי|הסירי אותי)$/.test(normalized);
}