import { db } from './storage';
import { decodeImage, inspectWallpaper } from './wallpapers';

export const WEBSITE_ICON_LIMITS = {
  bytes: 2 * 1024 * 1024,
  pixels: 4_000_000,
  side: 128,
};

/** Look for both visible ink and a meaningful transparent area. */
export function hasWebsiteIconTransparency(image: HTMLImageElement): boolean {
  const canvas = document.createElement('canvas');
  const scale = Math.min(
    1,
    WEBSITE_ICON_LIMITS.side /
      Math.max(image.naturalWidth, image.naturalHeight),
  );
  const width = Math.max(1, Math.round(image.naturalWidth * scale));
  const height = Math.max(1, Math.round(image.naturalHeight * scale));
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d');
  if (!context) return false;
  context.drawImage(image, 0, 0, width, height);
  const { data } = context.getImageData(0, 0, width, height);
  let transparent = 0;
  let visible = false;
  for (let i = 3; i < data.length; i += 4) {
    const alpha = data[i]!;
    if (alpha <= 16) transparent++;
    if (alpha >= 128) visible = true;
  }
  return visible && transparent >= width * height * 0.05;
}

export async function prepareWebsiteIcon(
  file: File,
  fromWebsite = false,
): Promise<Blob> {
  if (!file.size || file.size > WEBSITE_ICON_LIMITS.bytes)
    throw new Error('请选择不超过 2MB 的图标图片。');
  const bytes = new Uint8Array(await file.arrayBuffer());
  const nativeIcon =
    fromWebsite &&
    (file.type === 'image/svg+xml' ||
      ((file.type === 'image/x-icon' ||
        file.type === 'image/vnd.microsoft.icon') &&
        bytes[0] === 0 &&
        bytes[1] === 0 &&
        bytes[2] === 1 &&
        bytes[3] === 0));
  const valid =
    nativeIcon ||
    (file.type === 'image/png'
      ? [137, 80, 78, 71, 13, 10, 26, 10].every(
          (byte, index) => bytes[index] === byte,
        )
      : file.type === 'image/jpeg'
        ? bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255
        : file.type === 'image/webp' &&
          String.fromCharCode(...bytes.slice(0, 4)) === 'RIFF' &&
          String.fromCharCode(...bytes.slice(8, 12)) === 'WEBP');
  if (!valid) throw new Error('这张图片读不了，请换一张 PNG、WebP 或 JPG。');
  // Basic WebP containers do not carry VP8X dimensions; reject large lossless
  // or lossy frames before handing compressed data to the browser decoder.
  if (file.type === 'image/webp') {
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const chunk = String.fromCharCode(...bytes.slice(12, 16));
    let width = 0,
      height = 0;
    if (chunk === 'VP8L' && bytes.length >= 25 && bytes[20] === 47) {
      const bits = view.getUint32(21, true);
      width = 1 + (bits & 0x3fff);
      height = 1 + ((bits >>> 14) & 0x3fff);
    } else if (chunk === 'VP8 ' && bytes.length >= 30) {
      width = view.getUint16(26, true) & 0x3fff;
      height = view.getUint16(28, true) & 0x3fff;
    }
    if (width * height > WEBSITE_ICON_LIMITS.pixels)
      throw new Error('图片不能超过 400 万像素。');
  }
  try {
    if (!nativeIcon)
      inspectWallpaper(bytes, file.type, WEBSITE_ICON_LIMITS.pixels);
  } catch (error) {
    throw new Error(
      error instanceof Error
        ? error.message.replaceAll('壁纸', '图标')
        : '无法读取图片。',
      { cause: error },
    );
  }
  let image: HTMLImageElement;
  try {
    image = await decodeImage(file);
  } catch {
    throw new Error('没能读取这张图片。请换一张再试。');
  }
  if (
    !image.naturalWidth ||
    !image.naturalHeight ||
    image.naturalWidth * image.naturalHeight > WEBSITE_ICON_LIMITS.pixels
  )
    throw new Error('图片不能超过 400 万像素。');
  const scale = Math.min(
    1,
    WEBSITE_ICON_LIMITS.side / image.naturalWidth,
    WEBSITE_ICON_LIMITS.side / image.naturalHeight,
  );
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
  canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
  const context = canvas.getContext('2d');
  if (!context) throw new Error('无法处理图标图片。');
  context.drawImage(image, 0, 0, canvas.width, canvas.height);
  try {
    return await new Promise<Blob>((resolve, reject) =>
      canvas.toBlob(
        (blob) => (blob ? resolve(blob) : reject(new Error('图标处理失败。'))),
        'image/png',
      ),
    );
  } finally {
    canvas.width = canvas.height = 0;
  }
}

export async function saveWebsiteIcon(blob: Blob) {
  const id = Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) =>
    byte.toString(16).padStart(2, '0'),
  ).join('');
  await db.websiteIcons.add({ id, blob });
  return id;
}
// Only for newly staged resources which never reached the preference update.
export async function discardWebsiteIcon(id: string) {
  await db.websiteIcons.delete(id);
}

export type WebsiteIconStyle = 'monochrome' | 'grayscale' | 'original';

/** Recolor an already size-limited PNG. The monochrome PNG carries the alpha
 * mask, so the UI can apply the current theme color without reprocessing it. */
export async function styleWebsiteIcon(
  original: Blob,
  style: WebsiteIconStyle,
): Promise<Blob> {
  if (style === 'original') return original;
  const image = await decodeImage(original);
  const canvas = document.createElement('canvas');
  const { naturalWidth: width, naturalHeight: height } = image;
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('无法处理图标图片。');
  context.drawImage(image, 0, 0);
  if (style === 'grayscale') {
    context.clearRect(0, 0, width, height);
    context.filter = 'grayscale(100%)';
    context.drawImage(image, 0, 0);
  } else {
    const pixels = context.getImageData(0, 0, width, height);
    const { data } = pixels;
    const corners = [
      0,
      (width - 1) * 4,
      (height - 1) * width * 4,
      (width * height - 1) * 4,
    ];
    const distance = (i: number, j: number) =>
      Math.max(
        Math.abs(data[i]! - data[j]!),
        Math.abs(data[i + 1]! - data[j + 1]!),
        Math.abs(data[i + 2]! - data[j + 2]!),
      );
    const background = corners.find(
      (i) => corners.filter((j) => distance(i, j) <= 30).length >= 3,
    );
    if (background !== undefined && !corners.some((i) => data[i + 3]! < 245)) {
      const alpha = new Uint8ClampedArray(width * height);
      for (let i = 0; i < data.length; i += 4)
        alpha[i / 4] =
          data[i + 3]! *
          Math.min(1, Math.max(0, (distance(i, background) - 16) / 40));
      if (alpha.some((value) => value >= 32)) {
        for (let i = 0; i < data.length; i += 4) data[i + 3] = alpha[i / 4]!;
        context.putImageData(pixels, 0, 0);
      }
    } else if (corners.some((i) => data[i + 3]! < 245)) {
      // Solid-badge favicons (transparent corners + colored badge + inner glyph):
      // extract the high-contrast inner graphic instead of turning the badge solid.
      const totalPixels = width * height;
      const buckets = new Map<
        number,
        { count: number; r: number; g: number; b: number }
      >();
      let opaqueCount = 0;
      for (let i = 0; i < data.length; i += 4) {
        if (data[i + 3]! < 200) continue;
        opaqueCount++;
        const r = data[i]!;
        const g = data[i + 1]!;
        const b = data[i + 2]!;
        const key = ((r >> 4) << 8) | ((g >> 4) << 4) | (b >> 4);
        const bucket = buckets.get(key);
        if (bucket) {
          bucket.count++;
          bucket.r += r;
          bucket.g += g;
          bucket.b += b;
        } else {
          buckets.set(key, { count: 1, r, g, b });
        }
      }
      if (opaqueCount > totalPixels * 0.5 && buckets.size > 0) {
        let dominant = { count: 0, r: 0, g: 0, b: 0 };
        for (const bucket of buckets.values()) {
          if (bucket.count > dominant.count) dominant = bucket;
        }
        const dominantRatio = dominant.count / opaqueCount;
        const bgR = Math.round(dominant.r / dominant.count);
        const bgG = Math.round(dominant.g / dominant.count);
        const bgB = Math.round(dominant.b / dominant.count);
        const dominantDistance = (i: number) =>
          Math.max(
            Math.abs(data[i]! - bgR),
            Math.abs(data[i + 1]! - bgG),
            Math.abs(data[i + 2]! - bgB),
          );
        let fgCount = 0;
        for (let i = 0; i < data.length; i += 4) {
          if (data[i + 3]! >= 200 && dominantDistance(i) >= 60) fgCount++;
        }
        const fgRatio = fgCount / opaqueCount;
        if (dominantRatio >= 0.4 && fgRatio >= 0.03 && fgRatio <= 0.45) {
          const alpha = new Uint8ClampedArray(totalPixels);
          for (let i = 0; i < data.length; i += 4) {
            alpha[i / 4] =
              data[i + 3]! *
              Math.min(1, Math.max(0, (dominantDistance(i) - 24) / 48));
          }
          if (alpha.some((value) => value >= 32)) {
            for (let i = 0; i < data.length; i += 4)
              data[i + 3] = alpha[i / 4]!;
            context.putImageData(pixels, 0, 0);
          }
        }
      }
    }
  }
  return new Promise((resolve, reject) =>
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error('图标处理失败。'))),
      'image/png',
    ),
  );
}
