import { Inflate, Zip, ZipPassThrough } from 'fflate';
import { sha256 } from '@noble/hashes/sha2.js';
import { BACKUP_LIMITS, requireValue } from './backup-format';

const CHUNK = 1024;
export const hex = (bytes: Uint8Array) =>
  Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
export function aborted(signal?: AbortSignal) {
  signal?.throwIfAborted();
}
export async function digest(blob: Blob, signal?: AbortSignal) {
  const hash = sha256.create();
  for (let offset = 0; offset < blob.size; offset += 64 * 1024) {
    aborted(signal);
    hash.update(
      new Uint8Array(
        await blob.slice(offset, offset + 64 * 1024).arrayBuffer(),
      ),
    );
  }
  return hex(hash.digest());
}
export const jsonBlob = (value: unknown) => {
  const blob = new Blob([JSON.stringify(value)], { type: 'application/json' });
  requireValue(blob.size <= BACKUP_LIMITS.jsonBytes, 'JSON 超过 10MiB 限制。');
  return blob;
};

export async function packZip(files: Map<string, Blob>, signal?: AbortSignal) {
  const parts: BlobPart[] = [];
  let size = 0;
  let failure: Error | undefined;
  let finished = false;
  const zip = new Zip((error, chunk, final) => {
    if (error) {
      failure = error;
      return;
    }
    size += chunk.length;
    if (size > BACKUP_LIMITS.archiveBytes) {
      failure = new Error('备份超过 256MiB 限制。');
      return;
    }
    parts.push(new Uint8Array(chunk));
    finished = final;
  });
  try {
    for (const [name, blob] of files) {
      aborted(signal);
      const entry = new ZipPassThrough(name);
      zip.add(entry);
      for (let offset = 0; offset < blob.size; offset += 64 * 1024) {
        aborted(signal);
        entry.push(
          new Uint8Array(
            await blob.slice(offset, offset + 64 * 1024).arrayBuffer(),
          ),
          offset + 64 * 1024 >= blob.size,
        );
        if (failure) throw failure;
      }
      if (!blob.size) entry.push(new Uint8Array(), true);
    }
    zip.end();
    if (failure) throw failure;
    requireValue(finished, 'ZIP 未能完整生成。');
    return new Blob(parts, { type: 'application/zip' });
  } finally {
    zip.terminate();
  }
}

interface Entry {
  name: string;
  size: number;
  compressed: number;
  crc: number;
  method: number;
  flags: number;
  offset: number;
  data: number;
}
const allowed = (name: string) =>
  ['manifest.json', 'preferences.json', 'settings.json'].includes(name) ||
  /^assets\/[a-f0-9]{64}\.bin$/.test(name);
const utf8 = new TextDecoder('utf-8', { fatal: true });
const u32 = (bytes: Uint8Array, offset: number) =>
  new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength).getUint32(
    offset,
    true,
  );
const u16 = (bytes: Uint8Array, offset: number) =>
  new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength).getUint16(
    offset,
    true,
  );

/** Read directory and local headers before allocating any decompressed data.
 * Format 1 accepts ordinary STORE/DEFLATE ZIPs, not ZIP64/encrypted/multi-disk.
 */
export async function openZip(file: Blob, signal?: AbortSignal) {
  requireValue(
    file.size >= 22 && file.size <= BACKUP_LIMITS.archiveBytes,
    '备份文件无效或超过 256MiB。',
  );
  const tailStart = Math.max(0, file.size - 65557);
  const tail = new Uint8Array(await file.slice(tailStart).arrayBuffer());
  let end = -1;
  for (let i = tail.length - 22; i >= 0; i--)
    if (
      u32(tail, i) === 0x06054b50 &&
      i + 22 + u16(tail, i + 20) === tail.length
    ) {
      end = i;
      break;
    }
  requireValue(end >= 0, 'ZIP 目录损坏。');
  const count = u16(tail, end + 10),
    directorySize = u32(tail, end + 12),
    directoryOffset = u32(tail, end + 16);
  requireValue(
    u16(tail, end + 4) === 0 &&
      u16(tail, end + 6) === 0 &&
      u16(tail, end + 8) === count &&
      count >= 3 &&
      count <= BACKUP_LIMITS.entries &&
      directorySize <= BACKUP_LIMITS.directoryBytes &&
      directoryOffset + directorySize === tailStart + end,
    '不支持的 ZIP 目录、分卷、ZIP64 或条目数量。',
  );
  const directory = new Uint8Array(
    await file
      .slice(directoryOffset, directoryOffset + directorySize)
      .arrayBuffer(),
  );
  const entries = new Map<string, Entry>();
  let offset = 0,
    total = 0;
  for (let i = 0; i < count; i++) {
    aborted(signal);
    requireValue(
      offset + 46 <= directory.length && u32(directory, offset) === 0x02014b50,
      'ZIP 条目损坏。',
    );
    const flags = u16(directory, offset + 8),
      method = u16(directory, offset + 10);
    const crc = u32(directory, offset + 16),
      compressed = u32(directory, offset + 20),
      size = u32(directory, offset + 24);
    const nameSize = u16(directory, offset + 28),
      extra = u16(directory, offset + 30),
      comment = u16(directory, offset + 32);
    const local = u32(directory, offset + 42);
    requireValue(
      offset + 46 + nameSize + extra + comment <= directory.length,
      'ZIP 条目长度无效。',
    );
    const name = utf8.decode(
      directory.subarray(offset + 46, offset + 46 + nameSize),
    );
    requireValue(
      allowed(name) && !entries.has(name),
      'ZIP 包含不安全路径、未知文件或重复条目。',
    );
    requireValue(
      (flags & ~0x080e) === 0 &&
        [0, 8].includes(method) &&
        u16(directory, offset + 34) === 0 &&
        size !== 0xffffffff &&
        compressed !== 0xffffffff &&
        local < directoryOffset,
      '不支持加密、ZIP64 或特殊压缩方式。',
    );
    total += size;
    requireValue(
      total <= BACKUP_LIMITS.expandedBytes &&
        (!name.endsWith('.json') || size <= BACKUP_LIMITS.jsonBytes),
      'ZIP 解包大小超过限制。',
    );
    entries.set(name, {
      name,
      size,
      compressed,
      crc,
      method,
      flags,
      offset: local,
      data: 0,
    });
    offset += 46 + nameSize + extra + comment;
  }
  requireValue(offset === directory.length, 'ZIP 目录含多余内容。');
  let cursor = 0;
  for (const entry of [...entries.values()].sort(
    (a, b) => a.offset - b.offset,
  )) {
    requireValue(entry.offset === cursor, 'ZIP 条目重叠或存在隐藏内容。');
    const local = new Uint8Array(
      await file.slice(entry.offset, entry.offset + 30).arrayBuffer(),
    );
    requireValue(
      local.length === 30 &&
        u32(local, 0) === 0x04034b50 &&
        u16(local, 6) === entry.flags &&
        u16(local, 8) === entry.method,
      'ZIP 本地文件头与目录不一致。',
    );
    const nameSize = u16(local, 26),
      extraSize = u16(local, 28);
    const name = utf8.decode(
      await file
        .slice(entry.offset + 30, entry.offset + 30 + nameSize)
        .arrayBuffer(),
    );
    requireValue(name === entry.name, 'ZIP 本地路径与目录不一致。');
    entry.data = entry.offset + 30 + nameSize + extraSize;
    cursor = entry.data + entry.compressed;
    requireValue(
      cursor <= directoryOffset &&
        (entry.method !== 0 || entry.compressed === entry.size),
      'ZIP 文件大小无效。',
    );
    if (entry.flags & 8) {
      const descriptor = new Uint8Array(
        await file.slice(cursor, cursor + 16).arrayBuffer(),
      );
      requireValue(
        descriptor.length === 16 &&
          u32(descriptor, 0) === 0x08074b50 &&
          u32(descriptor, 4) === entry.crc &&
          u32(descriptor, 8) === entry.compressed &&
          u32(descriptor, 12) === entry.size,
        'ZIP 数据描述符无效。',
      );
      cursor += 16;
    } else
      requireValue(
        u32(local, 14) === entry.crc &&
          u32(local, 18) === entry.compressed &&
          u32(local, 22) === entry.size,
        'ZIP 文件头大小或校验值不一致。',
      );
  }
  requireValue(cursor === directoryOffset, 'ZIP 布局无效。');
  const extracted = new Set<string>();
  let actualTotal = 0;
  return {
    entries,
    async read(name: string, mime: string) {
      aborted(signal);
      const entry = entries.get(name);
      requireValue(entry && !extracted.has(name), 'ZIP 缺少文件或重复读取。');
      extracted.add(name);
      const parts: BlobPart[] = [];
      let length = 0,
        crc = 0xffffffff;
      const receive = (bytes: Uint8Array) => {
        length += bytes.length;
        actualTotal += bytes.length;
        requireValue(
          length <= entry.size && actualTotal <= BACKUP_LIMITS.expandedBytes,
          'ZIP 实际解压大小超限。',
        );
        crc = crcUpdate(crc, bytes);
        parts.push(new Uint8Array(bytes));
      };
      // DEFLATE has a finite expansion ratio (~1032:1); 1KiB input
      // slices bound each decoder allocation before the output budget check.
      const inflater = entry.method === 8 ? new Inflate(receive) : null;
      const inputChunk = inflater ? CHUNK : 64 * 1024;
      for (let start = 0; start < entry.compressed; start += inputChunk) {
        aborted(signal);
        const bytes = new Uint8Array(
          await file
            .slice(
              entry.data + start,
              entry.data + Math.min(start + inputChunk, entry.compressed),
            )
            .arrayBuffer(),
        );
        if (inflater)
          inflater.push(bytes, start + inputChunk >= entry.compressed);
        else receive(bytes);
      }
      requireValue(
        length === entry.size && (crc ^ 0xffffffff) >>> 0 === entry.crc,
        'ZIP 文件大小或 CRC 校验失败。',
      );
      return new Blob(parts, { type: mime });
    },
  };
}
const crcTable = Uint32Array.from({ length: 256 }, (_, i) => {
  let n = i;
  for (let bit = 0; bit < 8; bit++)
    n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1;
  return n >>> 0;
});
function crcUpdate(crc: number, bytes: Uint8Array) {
  for (const byte of bytes) crc = crcTable[(crc ^ byte) & 255]! ^ (crc >>> 8);
  return crc;
}
