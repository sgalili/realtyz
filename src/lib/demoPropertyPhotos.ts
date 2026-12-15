/** Photorealistic AI renders of invented properties (public/demo/properties/pN-K.jpg) for the demo workspace only. Never real listing photos. */
const photos = [1, 2, 3, 4, 5, 6, 7, 8].flatMap(n => [1, 2, 3, 4, 5, 6].map(k => `/demo/properties/p${n}-${k}.jpg`));
export function demoPropertyPhotos(index: number) {
  const origin = typeof window === 'undefined' ? '' : window.location.origin;
  const start = (index * 6) % photos.length;
  return [...photos.slice(start), ...photos.slice(0, start)].slice(0, 6).map(url => `${origin}${url}`);
}
