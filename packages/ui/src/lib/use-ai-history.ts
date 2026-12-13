import { useI18n } from './use-i18n';
export const AI_HISTORY_EXECUTION_LOCK = 'oripel:ai-history-execution';
import { useEffect, useRef, useState, useCallback } from 'react';
import type {
  AiHistoryService,
  HistoryData,
  HistorySession,
  HistoryEntry,
  HistoryState,
  HistoryStepItem,
  MultiStepOutcome,
} from '@oripel/core/ai-history';
import {
  AI_HISTORY_REASONING_LIMIT,
  multiHistoryLines,
} from '@oripel/core/ai-history';
import type { AiPreview } from '@oripel/core/ai';
type Input = {
  id: number;
  text: string;
  hasImage?: true;
  state: HistoryState;
  result: AiPreview | null;
  message?: string;
  reasoning?: string;
  steps?: HistoryStepItem[];
  overview?: NonNullable<HistoryEntry['overview']>;
  options?: NonNullable<HistoryEntry['options']>;
  suggestions?: NonNullable<HistoryEntry['suggestions']>;
  metrics?: NonNullable<HistoryEntry['metrics']>;
  error: string;
  note: string;
  summary?: string | undefined;
  confirmedAt?: number;
  verifiedAt?: number;
  multiOutcomes?: MultiStepOutcome[] | undefined;
};
function fallbackSessionTitle(raw: string | undefined): string {
  const cleaned = (raw ?? '')
    .trim()
    .replace(/^(?:请帮我|帮我|请问)[：:，,\s]*/u, '')
    .trim();
  return Array.from(cleaned).slice(0, 32).join('');
}

export function useAiHistory(
  service: AiHistoryService | undefined,
  options?: { enabled?: boolean },
) {
  const requestedEnabled = options?.enabled ?? true;
  const [activated, setActivated] = useState(requestedEnabled);
  if (requestedEnabled && !activated) setActivated(true);
  const { language } = useI18n();
  const [data, setData] = useState<HistoryData | null>(null);
  const [readonly, setReadonly] = useState(Boolean(service));
  const [selected, setSelected] = useState<HistorySession | null>(null);
  const [restored, setRestored] = useState<HistoryEntry[]>([]);
  const base = useRef<HistoryEntry[]>([]);
  const writable = useRef(false);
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
  const sessionTitleRef = useRef<string | undefined>(undefined);
  const setFailure = useCallback((value: string) => {
    errorRef.current = value;
    setError(value);
  }, []);
  const readVersion = useRef(0);
  const resetLive = useCallback(() => {
    generation.current++;
    live.current = null;
    dirty.current = null;
    created.current = false;
    writable.current = false;
    sessionTitleRef.current = undefined;
    ids.current.clear();
    base.current = [];
    setRestored([]);
    setReadonly(true);
  }, []);
  const read = useCallback(async () => {
    if (!service) return;
    const version = ++readVersion.current;
    try {
      const d = await service.request({ action: 'read' });
      if (version !== readVersion.current) return;
      if (epoch.current && epoch.current !== d.epoch) {
        resetLive();
        setFailure('');
      }
      epoch.current = d.epoch;
      setData(d);
      setSelected((previous) =>
        live.current && !created.current
          ? null
          : dirty.current && dirty.current.id === previous?.id
            ? previous
            : (d.sessions.find((s) => s.id === previous?.id) ??
              d.sessions[0] ??
              null),
      );
      if (
        writable.current &&
        created.current &&
        live.current &&
        !d.sessions.some((s) => s.id === live.current!.id)
      )
        setFailure('会话已在其他标签删除，旧记录不会恢复。');
      else if (
        writable.current &&
        created.current &&
        live.current &&
        d.sessions.find((s) => s.id === live.current!.id)?.owner !==
          live.current.owner
      )
        setFailure('会话已在其他标签继续，请重新读取后继续。');
    } catch {
      if (version !== readVersion.current) return;
      setFailure('无法读取历史，请重试；不会覆盖原记录。');
    }
  }, [service, setFailure, resetLive]);
  useEffect(() => {
    if (!activated) return;
    void read();
    return service?.subscribe(() => {
      void read();
    });
  }, [activated, service, read]);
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
          if (token !== generation.current) return;
          setFailure(
            cause instanceof Error ? cause.message : '历史保存失败，请重试。',
          );
        }
      })
      .finally(() => {
        setSaving(false);
      });
  }
  function stage(items: Input[], archive = false, sessionTitle?: string) {
    if (
      !service ||
      !writable.current ||
      !live.current ||
      (!items.length && !created.current)
    )
      return;
    const normalizedTitle = sessionTitle?.trim();
    if (normalizedTitle) sessionTitleRef.current = normalizedTitle;
    const previous = live.current;
    const now = Date.now();
    const entries: HistoryEntry[] = [
      ...base.current,
      ...items.map((item) => {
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
          ...(item.hasImage ? { hasImage: true } : {}),
          state: item.state,
          title: item.result?.title ?? '',
          lines: item.result
            ? [
                ...(item.confirmedAt
                  ? [
                      `用户确认时间：${new Date(item.confirmedAt).toISOString()}`,
                    ]
                  : []),
                ...(item.verifiedAt
                  ? [`结果核验时间：${new Date(item.verifiedAt).toISOString()}`]
                  : []),
                ...(item.steps?.length
                  ? [
                      ...(item.result.kind === 'query'
                        ? item.result.lines.filter(
                            (line) =>
                              line !== item.message &&
                              !/^步骤 \d+：/u.test(line),
                          )
                        : []),
                      ...(item.multiOutcomes?.flatMap((step) =>
                        step.state === 'failed' && step.message
                          ? [step.message]
                          : [],
                      ) ?? []),
                    ]
                  : multiHistoryLines(
                      item.result,
                      item.multiOutcomes,
                      item.state,
                      language,
                    ).filter((line) => line !== item.message)),
              ]
            : [],
          operation:
            item.result?.kind === 'multi' ||
            Boolean(item.result?.plan) ||
            Boolean(item.result?.settingsPlan),
          ...(item.message !== undefined ? { message: item.message } : {}),
          ...(item.reasoning
            ? { reasoning: item.reasoning.slice(0, AI_HISTORY_REASONING_LIMIT) }
            : {}),
          ...(item.steps?.length ? { steps: item.steps } : {}),
          ...(item.overview ? { overview: item.overview } : {}),
          ...(item.options ? { options: item.options } : {}),
          ...(item.suggestions ? { suggestions: item.suggestions } : {}),
          ...(item.metrics ? { metrics: item.metrics } : {}),
          error: item.error,
          note:
            item.state === 'saved' && item.summary ? item.summary : item.note,
        };
        if (
          old &&
          JSON.stringify({ ...entry, updatedAt: old.updatedAt }) ===
            JSON.stringify(old)
        )
          return old;
        return entry;
      }),
    ];
    const nextTitle =
      sessionTitleRef.current ?? fallbackSessionTitle(entries[0]?.text);
    if (
      JSON.stringify(entries) === JSON.stringify(previous.entries) &&
      nextTitle === previous.title &&
      (!archive || previous.archived)
    )
      return;
    const snapshot = {
      ...previous,
      entries,
      title: nextTitle,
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
    sessionTitleRef.current = undefined;
    ids.current.clear();
    base.current = [];
    setRestored([]);
    created.current = false;
    writable.current = true;
    live.current = {
      id: crypto.randomUUID(),
      owner: crypto.randomUUID(),
      revision: 0,
      title: '',
      createdAt: now,
      updatedAt: now,
      archived: false,
      entries: [],
    };
    setSelected(null);
    setReadonly(false);
    return true;
  }
  async function resume() {
    if (!service || !readonly) return;
    await flush();
    if (!selected) {
      if (!start()) throw new Error('无法开始会话，请重试。');
      return;
    }
    try {
      const d = await service.request({
        action: 'resume',
        epoch: epoch.current,
        id: selected.id,
        revision: selected.revision,
        owner: crypto.randomUUID(),
      });
      const s = d.sessions.find((item) => item.id === selected.id)!;
      generation.current++;
      liveEpoch.current = d.epoch;
      live.current = s;
      writable.current = true;
      created.current = true;
      sessionTitleRef.current =
        s.title && s.title !== '新会话' ? s.title : undefined;
      ids.current.clear();
      base.current = s.entries;
      setRestored(s.entries);
      setSelected(s);
      setData(d);
      setReadonly(false);
    } catch (cause) {
      setFailure(
        cause instanceof Error ? cause.message : '无法继续会话，请重试。',
      );
      throw cause;
    }
  }
  function archive(items: Input[], sessionTitle?: string) {
    if (!service) return;
    stage(items, true, sessionTitle);
    writable.current = false;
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
    if (!service || removing.current) return false;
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
      readVersion.current++;
      epoch.current = d.epoch;
      setData(d);
      if (!id || id === live.current?.id) resetLive();
      if (!id || id === selected?.id) {
        setSelected(d.sessions[0] ?? null);
        setReadonly(true);
      }
      setFailure(dirty.current ? '已清理记录，请重试保存尚未保存的历史。' : '');
      return true;
    } catch {
      setFailure('删除历史失败，原记录仍保留。');
      return false;
    } finally {
      removing.current = false;
      setSaving(false);
    }
  }
  function select(s: HistorySession) {
    writable.current = false;
    setSelected(s);
    setReadonly(true);
  }
  return {
    enabled: Boolean(service),
    readonly,
    selected,
    restored,
    data,
    error,
    saving,
    stage,
    flush,
    start,
    resume,
    archive,
    retry,
    remove,
    select,
    isRemoving: () => removing.current,
    async assertEpoch(expected: string | undefined) {
      if (
        service &&
        (await service.request({ action: 'read' })).epoch !== expected
      )
        throw new Error('历史已在其他标签清空，请重新生成计划。');
    },
  };
}
