/** Accept provider photos, never active content or unbounded data URLs. */
export function personalWaAvatar(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const image = value.trim();
  if (/^https:\/\//i.test(image)) return image;
  if (image.length > 2_000_000) return null;
  if (/^data:image\/(?:jpeg|png|webp);base64,[A-Za-z0-9+/]+={0,2}$/i.test(image)) return image;
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(image)) return null;
  const mime = image.startsWith('/9j/') ? 'jpeg' : image.startsWith('iVBORw0KGgo') ? 'png' : image.startsWith('UklGR') ? 'webp' : null;
  return mime ? `data:image/${mime};base64,${image}` : null;
}