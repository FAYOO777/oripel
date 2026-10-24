import { useEffect, useRef, useState, useCallback } from 'react';
import type {
  AiHistoryService,
  HistoryData,
  HistorySession,
  HistoryEntry,
  HistoryState,
} from '@fff/core/ai-history';
import { multiHistoryLines, type MultiStepOutcome } from '@fff/core/ai-multi';
import type { AiPreview } from '@fff/core/ai';
type Input = {
  id: number;
  text: string;
  state: HistoryState;
  result: AiPreview | null;
  error: string;
  note: string;
  draftVersion?: number | undefined;
  confirmedAt?: number;
  verifiedAt?: number;
  multiOutcomes?: MultiStepOutcome[] | undefined;
};
export function useAiHistory(service: AiHistoryService | undefined) {
  const [data, setData] = useState<HistoryData | null>(null);
  const [readonly, setReadonly] = useState(Boolean(service));
  const [selected, setSelected] = useState<HistorySession | null>(null);
  const [error, setError] = useState('');
  const errorRef = useRef('');
  const [saving, setSaving] = useState(false);
  const live = useRef<HistorySession | null>(null);
  const created = useRef(false);
  const removing = useRef(false);
  const dirty = useRef<HistorySession | null>(null);
  const queue = useRef<Promise<void>>(Promise.resolve());
  const epoch = useRef('');
  const liveEpoch = useRef('');
  const generation = useRef(0);
  const ids = useRef(new Map<number, string>());
  const setFailure = useCallback((value: string) => {
    errorRef.current = value;
    setError(value);
  }, []);
  const read = useCallback(async () => {
    if (!service) return;
    try {
      const d = await service.request({ action: 'read' });
      epoch.current = d.epoch;
      setData(d);
      setSelected((previous) =>
        dirty.current && dirty.current.id === previous?.id
          ? previous
          : (d.sessions.find((s) => s.id === previous?.id) ??
            d.sessions[0] ??
            null),
      );
      if (
        created.current &&
        live.current &&
        !d.sessions.some((s) => s.id === live.current!.id)
      )
        setFailure('会话已在其他标签删除，旧记录不会恢复。');
    } catch {
      setFailure('无法读取历史，请重试；不会覆盖原记录。');
    }
  }, [service, setFailure]);
  useEffect(() => {
    void read();
    return service?.subscribe(() => {
      void read();
    });
  }, [service, read]);
  function write(snapshot: HistorySession) {
    if (!service) return;
    dirty.current = snapshot;
    setSelected(snapshot);
    if (errorRef.current) return;
    const token = generation.current;
    setSaving(true);
    queue.current = queue.current
      .then(async () => {
        if (errorRef.current || token !== generation.current) return;
        try {
          const d = await service.request({
            action: 'put',
            epoch: liveEpoch.current,
            session: snapshot,
            create: !created.current,
          });
          if (token !== generation.current) return;
          created.current = true;
          setData(d);
          if (dirty.current?.revision === snapshot.revision) {
            dirty.current = null;
            setSelected((previous) =>
              previous?.id === snapshot.id
                ? (d.sessions.find((s) => s.id === snapshot.id) ?? snapshot)
                : previous,
            );
          }
        } catch (cause) {
          setFailure(
            cause instanceof Error ? cause.message : '历史保存失败，请重试。',
          );
        }
      })
      .finally(() => {
        setSaving(false);
      });
  }
  function stage(items: Input[], archive = false) {
    if (!service || !live.current || (!items.length && !created.current))
      return;
    const previous = live.current;
    const now = Date.now();
    const entries: HistoryEntry[] = items.map((item) => {
      let id = ids.current.get(item.id);
      if (!id) {
        id = crypto.randomUUID();
        ids.current.set(item.id, id);
      }
      const old = previous.entries.find((e) => e.id === id);
      const entry: HistoryEntry = {
        id,
        at: old?.at ?? now,
        updatedAt: now,
        executionAt:
          item.state === 'running'
            ? (old?.executionAt ?? now)
            : (old?.executionAt ?? null),
        text: item.text,
        state: item.state,
        title: item.result?.title ?? '',
        lines: item.result
          ? [
              ...(item.confirmedAt
                ? [`用户确认时间：${new Date(item.confirmedAt).toISOString()}`]
                : []),
              ...(item.verifiedAt
                ? [`结果核验时间：${new Date(item.verifiedAt).toISOString()}`]
                : []),
              ...multiHistoryLines(item.result, item.multiOutcomes, item.state),
            ]
          : [],
        operation:
          item.result?.kind === 'multi' ||
          Boolean(item.result?.plan) ||
          Boolean(item.draftVersion),
        error: item.error,
        note: item.note,
      };
      if (
        old &&
        JSON.stringify({ ...entry, updatedAt: old.updatedAt }) ===
          JSON.stringify(old)
      )
        return old;
      return entry;
    });
    if (
      JSON.stringify(entries) === JSON.stringify(previous.entries) &&
      (!archive || previous.archived)
    )
      return;
    const snapshot = {
      ...previous,
      entries,
      title: Array.from(entries[0]?.text ?? '新会话')
        .slice(0, 32)
        .join(''),
      revision: previous.revision + 1,
      updatedAt: now,
      archived: archive || previous.archived,
    };
    live.current = snapshot;
    write(snapshot);
  }
  async function flush() {
    await queue.current;
    if (errorRef.current) throw new Error(errorRef.current);
  }
  function start() {
    if (!service) return true;
    if (errorRef.current || dirty.current || !epoch.current) return false;
    const now = Date.now();
    generation.current++;
    liveEpoch.current = epoch.current;
    ids.current.clear();
    created.current = false;
    live.current = {
      id: crypto.randomUUID(),
      owner: crypto.randomUUID(),
      revision: 0,
      title: '新会话',
      createdAt: now,
      updatedAt: now,
      archived: false,
      entries: [],
    };
    setSelected(null);
    setReadonly(false);
    return true;
  }
  function archive(items: Input[]) {
    if (!service) return;
    stage(items, true);
    setReadonly(true);
  }
  async function retry() {
    const snapshot = dirty.current;
    setFailure('');
    if (snapshot) {
      write(snapshot);
      await flush();
    } else await read();
  }
  async function remove(id: string | null) {
    if (!service || removing.current) return;
    removing.current = true;
    setSaving(true);
    // Drain older writes before deleting, including failed work. No later retry
    // may resurrect a deleted session; the repository keeps tombstones/epochs.
    await queue.current;
    try {
      const d = await service.request(
        id
          ? { action: 'delete', id, epoch: epoch.current }
          : { action: 'clear' },
      );
      epoch.current = d.epoch;
      setData(d);
      if (!id || id === live.current?.id) {
        generation.current++;
        live.current = null;
        dirty.current = null;
        created.current = false;
        ids.current.clear();
      }
      setSelected(d.sessions[0] ?? null);
      setReadonly(true);
      setFailure(dirty.current ? '已清理记录，请重试保存尚未保存的历史。' : '');
    } catch {
      setFailure('删除历史失败，原记录仍保留。');
    } finally {
      removing.current = false;
      setSaving(false);
    }
  }
  function select(s: HistorySession) {
    setSelected(s);
    setReadonly(true);
  }
  return {
    enabled: Boolean(service),
    readonly,
    selected,
    data,
    error,
    saving,
    stage,
    flush,
    start,
    archive,
    retry,
    remove,
    select,
  };
}
