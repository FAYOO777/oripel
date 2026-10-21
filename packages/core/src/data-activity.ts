/** Memory-only coordination: no new storage keys and no persistent lock. */
let active = 0;
let revision = 0;
let guard = () => false;
let channel: BroadcastChannel | undefined;
const probes = new Map<string, { busy: boolean }>();
function announce(value: unknown) {
  try {
    channel?.postMessage(value);
  } catch {
    channel?.close();
    channel = undefined;
  }
}

function connect() {
  if (channel || typeof window === 'undefined' || !globalThis.BroadcastChannel)
    return;
  try {
    channel = new BroadcastChannel('fff-start:backup-activity');
  } catch {
    // Optional coordination must never break ordinary preference updates.
    return;
  }
  channel.onmessage = ({ data }: MessageEvent<unknown>) => {
    if (!data || typeof data !== 'object') return;
    const event = data as { type?: string; id?: string; busy?: boolean };
    if (event.type === 'write') revision++;
    if (event.type === 'probe' && typeof event.id === 'string')
      announce({
        type: 'reply',
        id: event.id,
        busy: active > 0 || guard(),
      });
    if (event.type === 'reply' && typeof event.id === 'string' && event.busy) {
      const probe = probes.get(event.id);
      if (probe) probe.busy = true;
    }
  };
}

export function registerBackupGuard(check: () => boolean) {
  guard = check;
  connect();
}

export function beginDataWrite() {
  connect();
  active++;
  revision++;
  announce({ type: 'write' });
  let ended = false;
  return () => {
    if (ended) return;
    ended = true;
    active--;
    revision++;
    announce({ type: 'write' });
  };
}

export function dataRevision() {
  return revision;
}

export async function assertDataIdle() {
  connect();
  if (active || guard())
    throw new Error('仍有未保存或正在写入的数据，请完成保存后重试。');
  if (!channel) return;
  const id = `${Date.now()}-${Math.random()}`;
  const probe = { busy: false };
  probes.set(id, probe);
  announce({ type: 'probe', id });
  try {
    // A bounded peer handshake, not a write lock. Snapshot comparison also
    // catches commits from older tabs which do not implement this protocol.
    await new Promise((resolve) => setTimeout(resolve, 100));
    if (probe.busy || active || guard())
      throw new Error(
        '当前页面或其他标签页仍有未保存或正在写入的数据，请稍后重试。',
      );
  } finally {
    probes.delete(id);
  }
}
