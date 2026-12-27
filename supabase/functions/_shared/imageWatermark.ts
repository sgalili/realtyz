// Stamps the TORAFF watermark on an image: centred at the bottom, 6px from the edge, small and half transparent,
// dark grey on light backgrounds and white on dark ones. JPEG and PNG only; anything else returns null.
import { decode, Image } from 'https://deno.land/x/imagescript@1.3.0/mod.ts';
import { WATERMARK_DARK_PNG, WATERMARK_LIGHT_PNG } from './watermarkOverlay.ts';

const overlays = new Map<string, Image>();
async function overlay(kind: 'dark' | 'light'): Promise<Image> {
  const cached = overlays.get(kind);
  if (cached) return cached;
  const b64 = kind === 'dark' ? WATERMARK_DARK_PNG : WATERMARK_LIGHT_PNG;
  const image = await decode(Uint8Array.from(atob(b64), c => c.charCodeAt(0))) as Image;
  overlays.set(kind, image);
  return image;
}

export function sniffImageMime(buf: Uint8Array): string {
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'image/jpeg';
  if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) return 'image/png';
  return '';
}

export async function watermarkImageBytes(bytes: Uint8Array): Promise<{ bytes: Uint8Array; mime: string } | null> {
  const mime = sniffImageMime(bytes);
  if (!mime) return null;
  let image: Image;
  try { image = await decode(bytes) as Image; } catch { return null; }
  if (!(image instanceof Image) || image.width < 80 || image.height < 60) return null;
  const fontPx = Math.round(Math.min(34, Math.max(11, image.width * 0.024)));
  const base = await overlay('dark');
  const scale = (fontPx * 1.15) / base.height;
  const w = Math.min(image.width - 4, Math.round(base.width * scale));
  const h = Math.max(1, Math.round(base.height * (w / base.width)));
  const x = Math.round((image.width - w) / 2), y = Math.max(0, image.height - 6 - h);
  // Brightness behind the text decides the colour.
  let sum = 0, count = 0;
  for (let yy = y + 1; yy <= Math.min(image.height, y + h); yy += 3) for (let xx = x + 1; xx <= x + w; xx += 6) {
    const [r, g, b] = Image.colorToRGBA(image.getPixelAt(xx, yy));
    sum += (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255; count++;
  }
  const light = count ? sum / count > 0.55 : false;
  const mark = (await overlay(light ? 'dark' : 'light')).clone().resize(w, h).opacity(light ? 0.55 : 0.6);
  image.composite(mark, x, y);
  const out = mime === 'image/png' ? await image.encode(1) : await image.encodeJPEG(90);
  return { bytes: out, mime };
}
