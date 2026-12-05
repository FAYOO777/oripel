import type { AiImageAttachment } from '@oripel/core/ai';

export const AI_IMAGE_TYPES = [
  'image/png',
  'image/jpeg',
  'image/webp',
  'image/gif',
];
const MAX_FILE_BYTES = 15 * 1024 * 1024;
const MAX_EDGE = 1280;
const QUALITY = 0.82;

export class AiImageError extends Error {
  constructor(readonly code: 'fileType' | 'fileSize' | 'decode') {
    super(code);
  }
}

export async function prepareAiImage(file: Blob): Promise<AiImageAttachment> {
  if (!AI_IMAGE_TYPES.includes(file.type)) throw new AiImageError('fileType');
  if (file.size > MAX_FILE_BYTES) throw new AiImageError('fileSize');

  try {
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, MAX_EDGE / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    try {
      const context = canvas.getContext('2d');
      if (!context) throw new AiImageError('decode');
      context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      let mimeType: AiImageAttachment['mimeType'] = 'image/webp';
      let dataUrl = canvas.toDataURL(mimeType, QUALITY);
      if (!dataUrl.startsWith('data:image/webp;base64,')) {
        context.globalCompositeOperation = 'destination-over';
        context.fillStyle = '#fff';
        context.fillRect(0, 0, canvas.width, canvas.height);
        mimeType = 'image/jpeg';
        dataUrl = canvas.toDataURL(mimeType, QUALITY);
      }
      if (!dataUrl.startsWith(`data:${mimeType};base64,`))
        throw new AiImageError('decode');
      return {
        dataUrl,
        mimeType,
        width: canvas.width,
        height: canvas.height,
        ...(file instanceof File && file.name ? { name: file.name } : {}),
      };
    } finally {
      bitmap.close();
    }
  } catch {
    throw new AiImageError('decode');
  }
}
