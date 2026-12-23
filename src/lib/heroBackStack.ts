import * as React from 'react';

/**
 * The pages the user walked through inside the app, so the hero can always offer a way back to the page he came from.
 * A page is its path, plus the Super Admin section. A tap in the side menu starts over: a page reached from the menu has no back.
 */
type Entry = { key: string; url: string };
const KEY = 'hero-back-stack';
let fromMenu = false;

function read(): Entry[] { try { const v = JSON.parse(window.sessionStorage.getItem(KEY) ?? '[]'); return Array.isArray(v) ? v.slice(-30) : []; } catch { return []; } }
function write(stack: Entry[]) { try { window.sessionStorage.setItem(KEY, JSON.stringify(stack.slice(-30))); } catch { /* optional */ } }
function pageKey(pathname: string, search: string) { const section = new URLSearchParams(search).get('section'); return section ? `${pathname}?section=${section}` : pathname; }

if (typeof window !== 'undefined') {
  window.addEventListener('click', event => {
    const target = event.target as Element | null;
    if (target?.closest?.('[data-sidebar], [data-app-sidebar]')) fromMenu = true;
  }, { capture: true });
}

/** The previous page's address, or null when there is none (first page, or reached from the side menu). */
export function useHeroBackTarget(pathname: string, searchKey: string): string | null {
  const [previous, setPrevious] = React.useState<string | null>(null);
  React.useEffect(() => {
    const search = window.location.search;
    const url = window.location.pathname + search;
    const key = pageKey(window.location.pathname, search);
    let stack = read();
    const top = stack.at(-1);
    if (fromMenu || !top) stack = [{ key, url }];
    else if (top.key === key) top.url = url;
    else if (stack.at(-2)?.key === key) { stack.pop(); stack[stack.length - 1] = { key, url }; }
    else stack.push({ key, url });
    fromMenu = false;
    write(stack);
    setPrevious(stack.length >= 2 ? stack[stack.length - 2]!.url : null);
  }, [pathname, searchKey]);
  return previous;
}
