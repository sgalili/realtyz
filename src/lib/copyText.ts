/**
 * Copies text on every browser: the Clipboard API first, then a hidden text area with the old copy command,
 * which still works inside embedded previews and some mobile browsers where the Clipboard API is blocked.
 */
export async function copyText(text: string): Promise<boolean> {
  try {
    if (typeof navigator !== 'undefined' && navigator.clipboard && window.isSecureContext) { await navigator.clipboard.writeText(text); return true; }
  } catch { /* fall through to the old way */ }
  try {
    const area = document.createElement('textarea');
    area.value = text;
    area.setAttribute('readonly', '');
    area.style.position = 'fixed'; area.style.top = '0'; area.style.left = '0'; area.style.opacity = '0'; area.style.fontSize = '16px';
    document.body.appendChild(area);
    area.focus(); area.select(); area.setSelectionRange(0, text.length);
    const ok = document.execCommand('copy');
    document.body.removeChild(area);
    return ok;
  } catch { return false; }
}
