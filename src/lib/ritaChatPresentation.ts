export const RITA_CHAT_GREETING = 'היי, אני ריטה. מה מביא אותך ל-TORAFF?';
export const RITA_CHAT_INPUT_MAX_HEIGHT = 128;

export function resizeRitaTextarea(textarea: HTMLTextAreaElement) {
  if (!textarea.value) {
    textarea.style.height = '';
    return;
  }
  textarea.style.height = 'auto';
  textarea.style.height = `${Math.min(textarea.scrollHeight, RITA_CHAT_INPUT_MAX_HEIGHT)}px`;
}


export type RitaActionLink = { label: string; href: string };
/** Pulls in-app action links ("[label](/path)") out of a Rita reply so chats can render them as buttons. */
export function extractRitaActionLinks(content: string): { text: string; links: RitaActionLink[] } {
  const links: RitaActionLink[] = [];
  const text = String(content ?? '').replace(/\[([^\]\n]{1,80})\]\((\/[^)\s]*)\)/g, (_m, label: string, href: string) => {
    if (!href.startsWith('//')) links.push({ label, href });
    return '';
  }).replace(/\n{3,}/g, '\n\n').trim();
  return { text, links };
}
