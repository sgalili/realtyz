/**
 * TORAFF watermark for every image that is shared or sent: a small, half transparent line
 * centred at the bottom, 6px from the edge, dark on light backgrounds and white on dark ones.
 */
export const WATERMARK_TEXT = 'משותף ב❤️ מטוראף: www.toraff.co.il';
export const WATERMARK_MARK = '-wm';

const WATERMARKABLE = new Set(['image/jpeg', 'image/png', 'image/webp']);

export function canWatermark(mime: string): boolean { return WATERMARKABLE.has(mime.toLowerCase()); }

/** Font size grows with the image but stays small: about 2.4% of the width, between 11px and 34px. */
export function watermarkFontSize(width: number): number { return Math.round(Math.min(34, Math.max(11, width * 0.024))); }

/** Light backgrounds (luminance above 0.55) get dark grey text, darker ones get white. */
export function watermarkColor(luminance: number): string { return luminance > 0.55 ? 'rgba(40,40,40,0.55)' : 'rgba(255,255,255,0.6)'; }

function loadImage(blob: Blob): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => { URL.revokeObjectURL(url); resolve(img); };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('image_decode_failed')); };
    img.src = url;
  });
}

/** Returns a new watermarked file; anything that cannot be watermarked comes back unchanged. */
export async function watermarkImageFile<T extends Blob>(file: T, name?: string): Promise<T | File> {
  if (typeof document === 'undefined' || !canWatermark(file.type)) return file;
  try {
    const img = await loadImage(file);
    const width = img.naturalWidth, height = img.naturalHeight;
    if (width < 80 || height < 60) return file;
    const canvas = document.createElement('canvas');
    canvas.width = width; canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return file;
    ctx.drawImage(img, 0, 0);
    const size = watermarkFontSize(width);
    ctx.font = `500 ${size}px Heebo, Rubik, Arial, sans-serif`;
    ctx.direction = 'rtl';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'bottom';
    const textWidth = Math.min(width, ctx.measureText(WATERMARK_TEXT).width);
    const sx = Math.max(0, Math.round((width - textWidth) / 2)), sy = Math.max(0, height - 6 - size);
    const sample = ctx.getImageData(sx, sy, Math.max(1, Math.round(textWidth)), Math.max(1, Math.min(size, height - sy)));
    let sum = 0;
    for (let i = 0; i < sample.data.length; i += 16) sum += (0.2126 * sample.data[i] + 0.7152 * sample.data[i + 1] + 0.0722 * sample.data[i + 2]) / 255;
    const luminance = sum / Math.max(1, sample.data.length / 16);
    ctx.fillStyle = watermarkColor(luminance);
    ctx.fillText(WATERMARK_TEXT, width / 2, height - 6);
    const type = file.type === 'image/png' ? 'image/png' : file.type === 'image/webp' ? 'image/webp' : 'image/jpeg';
    const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, type, 0.92));
    if (!blob) return file;
    const original = name ?? (file instanceof File ? file.name : 'image.jpg');
    const dot = original.lastIndexOf('.');
    const marked = dot > 0 ? `${original.slice(0, dot)}${WATERMARK_MARK}${original.slice(dot)}` : `${original}${WATERMARK_MARK}`;
    return new File([blob], marked, { type });
  } catch {
    return file;
  }
}
