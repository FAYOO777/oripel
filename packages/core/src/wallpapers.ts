import { db, type Wallpaper } from './storage';

export const WALLPAPER_LIMITS = {
  fileBytes: 10 * 1024 * 1024,
  pixels: 24_000_000,
  count: 20,
  totalBytes: 100 * 1024 * 1024,
};

export function wallpaperError(
  error: unknown,
  language: 'zh-CN' | 'en' = 'zh-CN',
) {
  if (language === 'en') {
    const name =
      error && typeof error === 'object' && 'name' in error ? error.name : '';
    if (name === 'QuotaExceededError')
      return 'Browser storage is full; the image was not saved.';
    if (name === 'SecurityError')
      return 'The browser blocked image storage. Check site permissions.';
    return 'The image could not be processed or image storage is unavailable. Try again.';
  }
  const name =
    error && typeof error === 'object' && 'name' in error ? error.name : '';
  if (name === 'QuotaExceededError') return '浏览器存储空间不足，图片未保存。';
  if (name === 'SecurityError') return '浏览器阻止了图片存储，请检查站点权限。';
  return error instanceof Error ? error.message : '图片存储暂不可用，请重试。';
}

export async function decodeImage(blob: Blob): Promise<HTMLImageElement> {
  const url = URL.createObjectURL(blob);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    return image;
  } finally {
    URL.revokeObjectURL(url);
  }
}

// Read bounded headers before decoding common large containers; reject animated
// PNG/WebP rather than accidentally introducing dynamic wallpapers.
export function inspectWallpaper(
  bytes: Uint8Array,
  type: string,
  maxPixels = WALLPAPER_LIMITS.pixels,
) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let width = 0,
    height = 0;
  if (type === 'image/png' && bytes.length >= 24) {
    width = view.getUint32(16);
    height = view.getUint32(20);
    for (let offset = 8; offset + 12 <= bytes.length;) {
      const length = view.getUint32(offset);
      if (
        String.fromCharCode(...bytes.slice(offset + 4, offset + 8)) === 'acTL'
      )
        throw new Error('暂不支持动态图片，请上传静态壁纸。');
      offset += length + 12;
    }
  } else if (
    type === 'image/webp' &&
    bytes.length >= 30 &&
    String.fromCharCode(...bytes.slice(12, 16)) === 'VP8X'
  ) {
    if (bytes[20]! & 2) throw new Error('暂不支持动态图片，请上传静态壁纸。');
    width = 1 + bytes[24]! + (bytes[25]! << 8) + (bytes[26]! << 16);
    height = 1 + bytes[27]! + (bytes[28]! << 8) + (bytes[29]! << 16);
  } else if (type === 'image/jpeg') {
    for (let offset = 2; offset + 4 < bytes.length;) {
      if (bytes[offset++] !== 255) break;
      while (bytes[offset] === 255) offset++;
      const marker = bytes[offset++];
      if (marker === 218 || marker === 217 || offset + 2 > bytes.length) break;
      const length = view.getUint16(offset);
      if (length < 2 || offset + length > bytes.length) break;
      if (
        [
          192, 193, 194, 195, 197, 198, 199, 201, 202, 203, 205, 206, 207,
        ].includes(marker!) &&
        length >= 7
      ) {
        height = view.getUint16(offset + 3);
        width = view.getUint16(offset + 5);
        break;
      }
      offset += length;
    }
  }
  if (width * height > maxPixels)
    throw new Error(
      `图片尺寸过大，请使用不超过 ${maxPixels / 10000} 万像素的图片。`,
    );
}

export async function saveWallpaper(file: File): Promise<Wallpaper> {
  if (!file.size || file.size > WALLPAPER_LIMITS.fileBytes)
    throw new Error('请选择不超过 10MB 的图片。');
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type))
    throw new Error('仅支持 JPG、PNG、WebP 图片。');
  const signature = new Uint8Array(await file.slice(0, 12).arrayBuffer());
  const valid =
    file.type === 'image/jpeg'
      ? signature[0] === 255 && signature[1] === 216 && signature[2] === 255
      : file.type === 'image/png'
        ? [137, 80, 78, 71, 13, 10, 26, 10].every((b, i) => signature[i] === b)
        : String.fromCharCode(...signature.slice(0, 4)) === 'RIFF' &&
          String.fromCharCode(...signature.slice(8, 12)) === 'WEBP';
  if (!valid) throw new Error('图片格式与内容不符，未保存。');
  inspectWallpaper(new Uint8Array(await file.arrayBuffer()), file.type);
  let image: HTMLImageElement;
  try {
    image = await decodeImage(file);
  } catch {
    throw new Error('图片损坏或无法解码，未保存。');
  }
  if (
    !image.naturalWidth ||
    !image.naturalHeight ||
    image.naturalWidth * image.naturalHeight > WALLPAPER_LIMITS.pixels
  )
    throw new Error('图片尺寸过大，请使用不超过 2400 万像素的图片。');
  const canvas = document.createElement('canvas');
  const scale = Math.min(
    1,
    360 / image.naturalWidth,
    240 / image.naturalHeight,
  );
  canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
  canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
  const context = canvas.getContext('2d');
  if (!context) throw new Error('无法生成图片缩略图，未保存。');
  context.drawImage(image, 0, 0, canvas.width, canvas.height);
  const thumbnail = await new Promise<Blob>((resolve, reject) =>
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error('缩略图生成失败。'))),
      'image/webp',
      0.8,
    ),
  );
  canvas.width = canvas.height = 0;
  const wallpaper: Wallpaper = {
    id: Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) =>
      byte.toString(16).padStart(2, '0'),
    ).join(''),
    name: file.name.slice(0, 180),
    createdAt: Date.now(),
    size: file.size,
    width: image.naturalWidth,
    height: image.naturalHeight,
    thumbnail,
  };
  await db.transaction('rw', db.wallpapers, db.wallpaperImages, async () => {
    const items = await db.wallpapers.toArray();
    if (items.length >= WALLPAPER_LIMITS.count)
      throw new Error('最多保存 20 张自定义壁纸，请先删除不需要的图片。');
    if (
      items.reduce((sum, item) => sum + item.size, 0) + file.size >
      WALLPAPER_LIMITS.totalBytes
    )
      throw new Error('壁纸总大小不能超过 100MB，请先删除不需要的图片。');
    await db.wallpaperImages.add({ id: wallpaper.id, blob: file });
    await db.wallpapers.add(wallpaper);
  });
  return wallpaper;
}

export async function deleteWallpaper(id: string) {
  await db.transaction('rw', db.wallpapers, db.wallpaperImages, async () => {
    await db.wallpapers.delete(id);
    await db.wallpaperImages.delete(id);
  });
}
