/** Photorealistic AI renders of invented properties (public/demo/properties/pN-K.jpg) for the demo workspace only. Never real listing photos. */
const photos = [1, 2, 3, 4, 5, 6, 7, 8].flatMap(n => [1, 2, 3, 4, 5, 6].map(k => `/demo/properties/p${n}-${k}.jpg`));
export function demoPropertyPhotos(index: number) {
  const origin = typeof window === 'undefined' ? '' : window.location.origin;
  const start = (index * 6) % photos.length;
  return [...photos.slice(start), ...photos.slice(0, start)].slice(0, 6).map(url => `${origin}${url}`);
}

type PhotoPool = { sale?: string[][]; rent?: string[][] };

/** Maps every /demo/properties/pN-K.jpg to a photo from the pool, by the demo property's deal type. */
export function demoPhotoMap(pool: PhotoPool, deals: string[]): Map<string, string> {
  const map = new Map<string, string>();
  const next: Record<string, number> = { sale: 0, rent: 0 };
  deals.forEach((deal, i) => {
    const key = deal === 'rent' ? 'rent' : 'sale';
    // Too few rent photos: borrow sale sets rather than leave broken frames.
    const own = pool[key] ?? [];
    const sets = own.length >= 3 ? own : [...own, ...(pool[key === 'rent' ? 'sale' : 'rent'] ?? [])];
    const set = sets.length ? sets[next[key]++ % sets.length] : undefined;
    if (!set?.length) return;
    for (let k = 1; k <= 6; k++) map.set(`/demo/properties/p${i + 1}-${k}.jpg`, set[(k - 1) % set.length]!);
  });
  return map;
}

/** Replaces demo photo paths inside every row, in place, so arrays shared between tables update together. */
export function applyDemoPhotoMap(root: unknown, map: Map<string, string>) {
  if (!map.size) return;
  // Keys are demo paths, or photos swapped in earlier that a later, cleaner pool replaces.
  const swap = (value: string) => { if (map.has(value)) return map.get(value)!; const m = value.match(/\/demo\/properties\/p\d+-\d+\.jpg/); return m ? map.get(m[0]) ?? value : value; };
  const seen = new Set<unknown>();
  const walk = (node: unknown) => {
    if (!node || typeof node !== 'object' || seen.has(node)) return;
    seen.add(node);
    if (Array.isArray(node)) { node.forEach((item, i) => { if (typeof item === 'string') node[i] = swap(item); else walk(item); }); return; }
    for (const [key, value] of Object.entries(node as Record<string, unknown>)) {
      if (typeof value === 'string') (node as Record<string, unknown>)[key] = swap(value); else walk(value);
    }
  };
  walk(root);
}
