// Observers often report the same resize or scroll during a width transition.
// Sample all queued geometry before applying the resulting DOM updates.
type Read = () => (() => void) | void;

const pending = new Set<Read>();
let frame: number | null = null;

export function queueLayoutRead(read: Read) {
  pending.add(read);
  frame ??= requestAnimationFrame(() => {
    frame = null;
    const reads = [...pending];
    pending.clear();
    const writes = reads.map((measure) => measure());
    for (const write of writes) write?.();
  });
}

export function cancelLayoutRead(read: Read) {
  pending.delete(read);
  if (pending.size === 0 && frame !== null) {
    cancelAnimationFrame(frame);
    frame = null;
  }
}
