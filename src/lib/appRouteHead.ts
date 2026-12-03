/** Generic account-page metadata never includes private account or workspace details. */
export const appRouteHead = (label: string) => {
  const title = `TORAFF | ${label}`;
  const description = `${label} ב-TORAFF, מערכת לניהול נדל״ן ותקשורת עם ריטה.`;
  return { meta: [
    { title },
    { name: 'description', content: description },
    { property: 'og:title', content: title },
    { property: 'og:description', content: description },
    { property: 'og:type', content: 'website' },
    { name: 'twitter:card', content: 'summary' },
  ] };
};