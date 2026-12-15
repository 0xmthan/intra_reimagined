// Gets a picked photo ready to upload, in the browser: phone photos are too large for the server, and
// keep which way up they are in EXIF, which the server strips (with the GPS), so they'd show sideways.
// Drawing the photo again fixes both: it comes out upright, within `maxSide`, and a lot smaller.

/** A file as a data: URL (blob: URLs made in a content script don't always load in the page). */
export const dataUrl = (file: Blob) =>
  new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });

/** Animated files lose their motion when drawn: those are uploaded as they are. */
async function isAnimated(file: File): Promise<boolean> {
  if (file.type === 'image/gif') return true;
  if (file.type === 'image/jpeg') return false;
  // PNG: an acTL chunk before the image data; WebP: the animation flag in its VP8X header. Read as
  // text: in Firefox a content script can't look inside a file's ArrayBuffer.
  const b = atob((await dataUrl(file.slice(0, 64 * 1024))).split(',')[1] ?? '');
  const tag = (i: number) => b.slice(i, i + 4);
  if (file.type === 'image/webp') return tag(12) === 'VP8X' && (b.charCodeAt(20) & 0x02) !== 0;
  const size = (i: number) => [0, 1, 2, 3].reduce((n, k) => n * 256 + b.charCodeAt(i + k), 0);
  for (let i = 8; i + 8 <= b.length && tag(i + 4) !== 'IDAT'; i += 12 + size(i)) {
    if (tag(i + 4) === 'acTL') return true;
  }
  return false;
}

/** `file` upright and at most `maxSide` px a side. Throws if the browser can't read it as an image. */
export async function prepareImage(file: File, maxSide: number): Promise<File> {
  if (await isAnimated(file)) return file;
  const img = await createImageBitmap(file); // applies the EXIF orientation
  try {
    const scale = Math.min(1, maxSide / Math.max(img.width, img.height));
    if (scale === 1 && file.type !== 'image/jpeg') return file; // only JPEGs need turning
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(img.width * scale));
    canvas.height = Math.max(1, Math.round(img.height * scale));
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('no canvas');
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    // PNG and WebP may be see-through: PNG keeps that everywhere.
    const type = file.type === 'image/jpeg' ? 'image/jpeg' : 'image/png';
    const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, type, 0.9));
    if (!blob) throw new Error('could not encode');
    return new File([blob], file.name, { type });
  } finally {
    img.close();
  }
}
