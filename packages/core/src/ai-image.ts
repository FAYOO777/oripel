export interface AiImageAttachment {
  dataUrl: string;
  mimeType: 'image/webp' | 'image/jpeg';
  width: number;
  height: number;
  name?: string;
}

// Keep inline image payloads out of text even if an upstream model echoes one.
export function stripAiInlineImages(text: string): string {
  return text.replace(
    /data:image\/[a-z0-9.+-]*(?:;base64,[a-z0-9+/_=-]*)?/giu,
    '',
  );
}
