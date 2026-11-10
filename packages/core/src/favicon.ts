import { saveWebsiteIcon } from './website-icons';
import { db } from './storage';
import { inspectWallpaper } from './wallpapers';
import {
  FAVICON_SIZES,
  type FaviconReference,
  type FaviconSize,
} from './identity';

export const FAVICON_LIMITS = {
  bytes: 1024 * 1024,
  pixels: 4_000_000,
  timeout: 5000,
  totalTimeout: 10_000,
  svgNodes: 2000,
  icoFrames: 32,
} as const;
const pngSignature = [137, 80, 78, 71, 13, 10, 26, 10];
const isPng = (bytes: Uint8Array) =>
  pngSignature.every((byte, i) => bytes[i] === byte);
function pngSize(bytes: Uint8Array) {
  if (
    !isPng(bytes) ||
    bytes.length < 33 ||
    String.fromCharCode(...bytes.slice(12, 16)) !== 'IHDR'
  )
    throw new Error('PNG 文件头损坏。');
  inspectWallpaper(bytes, 'image/png', FAVICON_LIMITS.pixels);
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const width = view.getUint32(16),
    height = view.getUint32(20);
  if (!width || width !== height) throw new Error('PNG 必须使用正方形画布。');
  let end = false;
  for (let offset = 8; offset < bytes.length;) {
    if (offset + 12 > bytes.length) throw new Error('PNG 数据不完整。');
    const length = view.getUint32(offset);
    if (length > bytes.length - offset - 12)
      throw new Error('PNG 数据不完整。');
    const type = String.fromCharCode(...bytes.slice(offset + 4, offset + 8));
    offset += length + 12;
    if (type === 'IEND') {
      end = offset === bytes.length;
      break;
    }
  }
  if (!end) throw new Error('PNG 数据不完整。');
  return width;
}

// Never inject source into the document. This detached XML tree is validated,
// then rendered as an image with a bounded raster viewport.
function svgBlob(source: string) {
  if (/<!DOCTYPE|<!ENTITY|<\?/i.test(source.replace(/^\s*<\?xml[^?]*\?>/, '')))
    throw new Error('SVG 不支持文档实体或处理指令。');
  const doc = new DOMParser().parseFromString(source, 'image/svg+xml');
  const root = doc.documentElement;
  if (
    doc.querySelector('parsererror') ||
    root.localName !== 'svg' ||
    root.namespaceURI !== 'http://www.w3.org/2000/svg'
  )
    throw new Error('SVG XML 无效。');
  const viewBox = (root.getAttribute('viewBox') ?? '').trim();
  const number = '[+-]?(?:\\d+\\.?\\d*|\\.\\d+)(?:[eE][+-]?\\d+)?';
  const separator = '(?:\\s+,?\\s*|,\\s*)';
  const validBox = new RegExp(`^${number}(?:${separator}${number}){3}$`).test(
    viewBox,
  );
  const box = viewBox.split(/[\s,]+/).map(Number);
  if (
    !validBox ||
    box.length !== 4 ||
    !box.every(Number.isFinite) ||
    box.some((n) => Math.abs(n) > 1e6) ||
    box[2]! <= 0 ||
    box[2] !== box[3]
  )
    throw new Error('SVG 需要有效的正方形 viewBox。');
  const allowed = new Set(
    'svg g defs path rect circle ellipse line polyline polygon linearGradient radialGradient stop clipPath mask pattern use symbol title desc style'.split(
      ' ',
    ),
  );
  const nodes = [...doc.querySelectorAll('*')];
  if (nodes.length > FAVICON_LIMITS.svgNodes)
    throw new Error('SVG 内容过于复杂（最多 2000 个元素）。');
  const ids = new Set(nodes.map((node) => node.id).filter(Boolean));
  function localReference(value: string) {
    if (!/^#[a-z0-9_.:-]+$/i.test(value) || !ids.has(value.slice(1)))
      throw new Error('SVG 仅支持指向文件内部有效元素的引用，不支持外部资源。');
  }
  function css(value: string) {
    if (/[\\@]|\/\*|animation|transition|expression|font|var\s*\(/i.test(value))
      throw new Error(
        'SVG 不支持动态样式、字体依赖或复杂 CSS，请使用静态图形并将文字转为路径。',
      );
    for (const match of value.matchAll(/url\s*\(([^)]*)\)/gi))
      localReference(match[1]!.trim().replace(/^['"]|['"]$/g, ''));
  }
  for (const node of nodes) {
    if (node.namespaceURI !== root.namespaceURI || !allowed.has(node.localName))
      throw new Error(
        `SVG 不支持 ${node.localName} 元素，请使用静态、自包含的图形，文字转为路径。`,
      );
    if (node.localName === 'style') css(node.textContent ?? '');
    for (const attr of [...node.attributes]) {
      if (
        /^on/i.test(attr.localName) ||
        ['base', 'src'].includes(attr.localName)
      )
        throw new Error('SVG 不允许事件处理或外部资源。');
      if (attr.localName === 'href') localReference(attr.value);
      if (attr.localName === 'style' || /url\s*\(/i.test(attr.value))
        css(attr.value);
      if (/animation|transition/i.test(attr.localName))
        throw new Error('SVG 不支持动态内容。');
    }
    // Recursive use chains can exhaust a decoder despite a tiny source file.
    if (node.localName === 'use') {
      const target = doc.getElementById(
        (
          node.getAttribute('href') ??
          node.getAttributeNS('http://www.w3.org/1999/xlink', 'href') ??
          ''
        ).slice(1),
      );
      if (
        !target ||
        target.localName === 'use' ||
        target.querySelector('use') ||
        target.contains(node)
      )
        throw new Error('SVG 不支持嵌套或循环 use 引用。');
    }
  }
  const units: Record<string, number> = {
    '': 1,
    px: 1,
    pt: 96 / 72,
    pc: 16,
    mm: 96 / 25.4,
    cm: 96 / 2.54,
    in: 96,
    '%': 1,
  };
  const dimensions = ['width', 'height'].map((key) => {
    const value = root.getAttribute(key);
    if (value === null) return null;
    const match = new RegExp(`^(${number})(px|pt|pc|mm|cm|in|%)?$`, 'i').exec(
      value.trim(),
    );
    if (!match || !Number.isFinite(Number(match[1])) || Number(match[1]) <= 0)
      throw new Error('SVG 画布尺寸无效或依赖不支持的单位。');
    const unit = (match[2] ?? '').toLowerCase();
    return { value: Number(match[1]) * units[unit]!, percent: unit === '%' };
  });
  const [width, height] = dimensions;
  if (
    width &&
    height &&
    (width.percent !== height.percent ||
      Math.abs(width.value - height.value) >
        Math.max(width.value, height.value) * 1e-6)
  )
    throw new Error('SVG 需要正方形画布（width 与 height 等长）。');
  root.setAttribute('width', '48');
  root.setAttribute('height', '48');
  return new Blob([new XMLSerializer().serializeToString(doc)], {
    type: 'image/svg+xml',
  });
}

async function decode(blob: Blob, signal?: AbortSignal) {
  signal?.throwIfAborted();
  const url = URL.createObjectURL(blob),
    image = new Image();
  let timer: ReturnType<typeof setTimeout> | undefined;
  let rejectAbort: (reason: unknown) => void;
  const cancelled = new Promise<never>((_, reject) => {
    rejectAbort = reject;
  });
  const abort = () => {
    image.src = '';
    rejectAbort(signal?.reason);
  };
  signal?.addEventListener('abort', abort, { once: true });
  try {
    image.src = url;
    await Promise.race([
      image.decode(),
      cancelled,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => {
          image.src = '';
          reject(new Error('图标解码超时，请简化文件后重试。'));
        }, FAVICON_LIMITS.timeout);
      }),
    ]);
    signal?.throwIfAborted();
    return image;
  } catch (error) {
    signal?.throwIfAborted();
    throw new Error(
      error instanceof Error && error.message.includes('超时')
        ? error.message
        : '图标数据损坏或无法解码。',
      { cause: error },
    );
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', abort);
    URL.revokeObjectURL(url);
  }
}
async function raster(blob: Blob, size: FaviconSize, signal?: AbortSignal) {
  const image = await decode(blob, signal);
  if (
    image.naturalWidth !== image.naturalHeight ||
    !image.naturalWidth ||
    image.naturalWidth * image.naturalHeight > FAVICON_LIMITS.pixels
  )
    throw new Error('图标实际解码尺寸无效。');
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  try {
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('无法生成图标。');
    ctx.drawImage(image, 0, 0, size, size);
    return await new Promise<Blob>((resolve, reject) =>
      canvas.toBlob(
        (blob) =>
          blob ? resolve(blob) : reject(new Error('图标 PNG 生成失败。')),
        'image/png',
      ),
    );
  } finally {
    canvas.width = canvas.height = 0;
  }
}
function icoFrames(bytes: Uint8Array) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const count = view.getUint16(4, true),
    frames = new Map<number, Blob>(),
    all: [number, Blob][] = [],
    depths = new Map<number, number>();
  if (
    !count ||
    count > FAVICON_LIMITS.icoFrames ||
    6 + count * 16 > bytes.length
  )
    throw new Error('ICO 目录损坏或帧数超过 32。');
  for (let i = 0; i < count; i++) {
    const offset = 6 + i * 16,
      width = bytes[offset] || 256,
      height = bytes[offset + 1] || 256;
    const length = view.getUint32(offset + 8, true),
      start = view.getUint32(offset + 12, true);
    try {
      if (
        width !== height ||
        start < 6 + count * 16 ||
        length < 40 ||
        start + length > bytes.length
      )
        throw new Error('帧边界无效');
      const data = bytes.slice(start, start + length),
        frame = new DataView(data.buffer);
      if (isPng(data)) {
        if (pngSize(data) !== width) throw new Error('PNG 实际尺寸与目录不符');
      } else {
        const header = frame.getUint32(0, true),
          bpp = frame.getUint16(14, true);
        const colors = frame.getUint32(32, true) || (bpp <= 8 ? 2 ** bpp : 0);
        const rowBytes = Math.ceil((width * bpp) / 32) * 4;
        const maskBytes = Math.ceil(width / 32) * 4 * height;
        if (
          ![40, 108, 124].includes(header) ||
          frame.getInt32(4, true) !== width ||
          frame.getInt32(8, true) !== height * 2 ||
          frame.getUint16(12, true) !== 1 ||
          ![1, 4, 8, 24, 32].includes(bpp) ||
          frame.getUint32(16, true) !== 0 ||
          colors > 256 ||
          header +
            colors * 4 +
            rowBytes * height +
            (bpp === 32 ? 0 : maskBytes) >
            length
        )
          throw new Error('DIB 实际尺寸、格式或像素数据无效');
      }
      const single = new Uint8Array(22 + length),
        out = new DataView(single.buffer);
      single.set([0, 0, 1, 0, 1, 0]);
      single.set(bytes.slice(offset, offset + 16), 6);
      out.setUint32(18, 22, true);
      single.set(data, 22);
      const blob = new Blob([single], { type: 'image/x-icon' });
      all.push([width, blob]);
      const depth = isPng(data) ? 32 : frame.getUint16(14, true);
      if (depth >= (depths.get(width) ?? 0)) {
        depths.set(width, depth);
        frames.set(width, blob);
      }
    } catch (error) {
      throw new Error(
        `ICO ${width}×${height} 帧损坏或不支持：${error instanceof Error ? error.message : '数据无效'}。`,
        { cause: error },
      );
    }
  }
  const missing = FAVICON_SIZES.filter((size) => !frames.has(size));
  if (missing.length)
    throw new Error(
      `ICO 缺少 ${missing.map((s) => `${s}×${s}`).join('、')} 像素尺寸。`,
    );
  return { selected: frames, all };
}
export async function prepareFavicon(
  file: File,
  signal?: AbortSignal,
): Promise<Record<FaviconSize, Blob>> {
  if (!file.size || file.size > FAVICON_LIMITS.bytes)
    throw new Error('请选择不超过 1 MB 的 SVG、ICO 或 PNG 文件。');
  signal = signal
    ? AbortSignal.any([
        signal,
        AbortSignal.timeout(FAVICON_LIMITS.totalTimeout),
      ])
    : AbortSignal.timeout(FAVICON_LIMITS.totalTimeout);
  const bytes = new Uint8Array(await file.arrayBuffer());
  signal?.throwIfAborted();
  let frames: ReturnType<typeof icoFrames> | undefined, source: Blob;
  if (isPng(bytes)) {
    if (pngSize(bytes) < 64)
      throw new Error('PNG 至少需要 64×64 像素，推荐 128×128。');
    source = new Blob([bytes], { type: 'image/png' });
  } else if (
    bytes[0] === 0 &&
    bytes[1] === 0 &&
    bytes[2] === 1 &&
    bytes[3] === 0 &&
    bytes.length >= 6
  ) {
    frames = icoFrames(bytes);
    source = file;
  } else {
    try {
      source = svgBlob(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
    } catch (error) {
      throw new Error(
        error instanceof Error
          ? error.message
          : '仅支持内容有效的 SVG、ICO 或 PNG。',
        { cause: error },
      );
    }
  }
  const result = {} as Record<FaviconSize, Blob>;
  if (frames) {
    // Validate every actual frame, including optional sizes, before applying any.
    for (const [size, frame] of frames.all) {
      try {
        const image = await decode(frame, signal);
        if (image.naturalWidth !== size || image.naturalHeight !== size)
          throw new Error('实际解码尺寸与目录不符');
      } catch (error) {
        throw new Error(
          `ICO ${size}×${size} 帧损坏：${error instanceof Error ? error.message : '无法解码'}。`,
          { cause: error },
        );
      }
    }
  }
  for (const size of FAVICON_SIZES)
    result[size] = await raster(
      frames?.selected.get(size) ?? source,
      size,
      signal,
    );
  return result;
}
export async function saveFavicon(
  frames: Record<FaviconSize, Blob>,
): Promise<FaviconReference> {
  const refs = {} as FaviconReference;
  await db.transaction('rw', db.websiteIcons, async () => {
    for (const size of FAVICON_SIZES) {
      refs[size] = await saveWebsiteIcon(frames[size]);
    }
  });
  return refs;
}
/** Only discard staged frames which have never reached the preference store. */
export async function discardFavicon(refs: FaviconReference) {
  await db.websiteIcons.bulkDelete(FAVICON_SIZES.map((size) => refs[size]));
}
