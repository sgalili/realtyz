/** The filter labels under the hero stay on screen; an open card pins right under them and the page stops scrolling. */
export const STICKY_LABELS_ATTR = 'data-sticky-labels';

/** The bottom edge an open card pins to: under the labels, or under the hero when a page has no labels. */
export function labelsBottom(): number {
  const labels = document.querySelector(`[${STICKY_LABELS_ATTR}]`);
  const hero = document.querySelector('[data-page-hero]');
  // Labels that already scrolled away (not sticky on this screen) must not pull the card up under the hero.
  const bottoms = [labels, hero].map(el => el?.getBoundingClientRect().bottom ?? 0);
  return Math.round(Math.max(0, ...bottoms));
}

/** The element that scrolls the page around `el` (the app's main area, not the window). */
export function pageScroller(el: Element | null): HTMLElement {
  let node = el?.parentElement ?? null;
  while (node && node !== document.body) {
    const oy = getComputedStyle(node).overflowY;
    if ((oy === 'auto' || oy === 'scroll') && node.scrollHeight > node.clientHeight) return node;
    node = node.parentElement;
  }
  return (document.scrollingElement as HTMLElement) ?? document.documentElement;
}

/** Scrolls so `el`'s top sits right under the labels. */
export function pinUnderLabels(el: Element) {
  const scroller = pageScroller(el);
  scroller.scrollBy({ top: el.getBoundingClientRect().top - labelsBottom(), behavior: 'smooth' });
  return scroller;
}

/** Stops the page from scrolling (only the open card scrolls) until the returned function is called. */
export function lockPageScroll(scroller: HTMLElement) {
  const before = scroller.style.overflowY;
  scroller.style.overflowY = 'hidden';
  return () => { scroller.style.overflowY = before; };
}
