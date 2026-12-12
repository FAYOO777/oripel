import { translate, type AppLanguage, type MessageKey } from './i18n';
import { AI_PROMPT_MAX_LENGTH } from './ai-limits';
import type { AiPreview } from './ai';
import {
  aiActionLabel,
  localizedActionTitle,
  mapAiOverviewText,
  parseAiOverview,
  parseQuickReplies,
  type AiDiscussionOption,
  type AiSuggestion,
  type AiOverview,
} from './ai-discussion-display';
import { stripAiInlineImages } from './ai-image';
import type { AiExplorationStep } from './ai-discussion';
import { parseAiReplyMetrics, type AiReplyMetrics } from './ai-usage';

// View-only records: executable plans and navigation baselines never cross here.
export const AI_HISTORY_KEY = 'oripel:ai-history:v1';
export type HistoryState =
  | 'loading'
  | 'ready'
  | 'pending'
  | 'running'
  | 'saved'
  | 'unsaved'
  | 'failed'
  | 'cancelled';
export const AI_HISTORY_REASONING_LIMIT = 8000;
export interface HistoryStepItem {
  action?: string;
  title: string;
  category?: string;
  url?: string;
  renameFrom?: string;
  renameTo?: string;
  dependsOn?: string[];
  status?: string;
}
export interface HistoryEntry {
  id: string;
  at: number;
  updatedAt: number;
  executionAt: number | null;
  text: string;
  hasImage?: true;
  state: HistoryState;
  title: string;
  lines: string[];
  operation: boolean;
  error: string;
  note: string;
  message?: string;
  reasoning?: string;
  explorations?: AiExplorationStep[];
  steps?: HistoryStepItem[];
  overview?: AiOverview;
  options?: AiDiscussionOption[];
  suggestions?: AiSuggestion[];
  metrics?: AiReplyMetrics;
}
export interface HistorySession {
  id: string;
  owner: string;
  revision: number;
  title: string;
  createdAt: number;
  updatedAt: number;
  archived: boolean;
  entries: HistoryEntry[];
}
export interface HistoryData {
  version: 1;
  epoch: string;
  sessions: HistorySession[];
  deleted: string[];
}
export type HistoryCommand =
  | { action: 'read' }
  | { action: 'clear' }
  | { action: 'delete'; epoch: string; id: string }
  | {
      action: 'resume';
      epoch: string;
      id: string;
      revision: number;
      owner: string;
    }
  | { action: 'put'; epoch: string; session: HistorySession; create: boolean };
export interface AiHistoryService {
  request(command: HistoryCommand): Promise<HistoryData>;
  subscribe(listener: () => void): () => void;
}
const fail = () => {
  throw new Error('历史数据无法识别，已保留原记录；可确认清空后重新开始。');
};
const MAX_HISTORY_SESSIONS = 50;
const MAX_HISTORY_BYTES = 2 * 1024 * 1024;
const bytes = (value: unknown) =>
  new TextEncoder().encode(JSON.stringify(value)).length;
function object(
  value: unknown,
  fields: readonly string[],
  optional: readonly string[] = [],
): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value))
    return fail();
  const v = value as Record<string, unknown>;
  if (
    Object.keys(v).some((k) => !fields.includes(k) && !optional.includes(k)) ||
    fields.some((k) => !Object.hasOwn(v, k))
  )
    return fail();
  return v;
}
function str(value: unknown, max = 131072): string {
  if (typeof value !== 'string' || value.length > max) return fail();
  return stripAiInlineImages(value);
}
function number(value: unknown): number {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 0)
    return fail();
  return value;
}
function id(value: unknown): string {
  const s = str(value, 80);
  if (!/^[a-zA-Z0-9-]+$/u.test(s) || !s) return fail();
  return s;
}
const stepTextFields = [
  'action',
  'category',
  'url',
  'renameFrom',
  'renameTo',
  'status',
] as const;

function parseHistoryStep(value: unknown): HistoryStepItem {
  const raw = object(value, ['title'], [...stepTextFields, 'dependsOn']);
  const step: HistoryStepItem = { title: str(raw.title) };
  for (const field of stepTextFields) {
    if (raw[field] !== undefined) step[field] = str(raw[field]);
  }
  if (raw.dependsOn !== undefined) {
    if (!Array.isArray(raw.dependsOn)) return fail();
    step.dependsOn = raw.dependsOn.map((v) => str(v));
  }
  return step;
}

export function parseHistorySession(value: unknown): HistorySession {
  const s = object(value, [
    'id',
    'owner',
    'revision',
    'title',
    'createdAt',
    'updatedAt',
    'archived',
    'entries',
  ]);
  if (
    typeof s.archived !== 'boolean' ||
    !Array.isArray(s.entries) ||
    s.entries.length > 100
  )
    return fail();
  const entries = s.entries.map((value) => {
    const e = object(
      value,
      [
        'id',
        'at',
        'updatedAt',
        'executionAt',
        'text',
        'state',
        'title',
        'lines',
        'operation',
        'error',
        'note',
      ],
      [
        'message',
        'hasImage',
        'reasoning',
        'explorations',
        'steps',
        'overview',
        'metrics',
        'options',
        'suggestions',
      ],
    );
    if (
      ![
        'loading',
        'ready',
        'pending',
        'running',
        'saved',
        'unsaved',
        'failed',
        'cancelled',
      ].includes(String(e.state)) ||
      typeof e.operation !== 'boolean' ||
      (e.hasImage !== undefined && e.hasImage !== true) ||
      !Array.isArray(e.lines) ||
      e.lines.length > 500
    )
      return fail();
    const entry: HistoryEntry = {
      id: id(e.id),
      at: number(e.at),
      updatedAt: number(e.updatedAt),
      executionAt: e.executionAt === null ? null : number(e.executionAt),
      text: str(e.text, AI_PROMPT_MAX_LENGTH),
      ...(e.hasImage === true ? { hasImage: true as const } : {}),
      state: e.state as HistoryState,
      title: str(e.title),
      lines: e.lines.map((v) => str(v)),
      operation: e.operation,
      error: str(e.error),
      note: str(e.note),
      ...parseQuickReplies(e),
    };
    if (e.message !== undefined) entry.message = str(e.message);
    if (e.reasoning !== undefined)
      entry.reasoning = str(e.reasoning, AI_HISTORY_REASONING_LIMIT);
    if (e.explorations !== undefined) {
      if (!Array.isArray(e.explorations) || e.explorations.length > 10)
        return fail();
      entry.explorations = e.explorations.map((item) => {
        const record = object(item, ['label', 'summary']);
        return {
          label: str(record.label, 200),
          summary: str(record.summary, 200),
        };
      });
    }
    if (e.steps !== undefined) {
      if (!Array.isArray(e.steps)) return fail();
      entry.steps = e.steps.map(parseHistoryStep);
    }
    const overview = parseAiOverview(e.overview);
    if (overview) entry.overview = overview;
    const metrics = parseAiReplyMetrics(e.metrics);
    if (metrics) entry.metrics = metrics;
    if (bytes(entry) > 256 * 1024)
      throw new Error('单轮历史超过 256 KiB，请缩小查询；原历史未被删除。');
    return entry;
  });
  if (new Set(entries.map((e) => e.id)).size !== entries.length) return fail();
  return {
    id: id(s.id),
    owner: id(s.owner),
    revision: number(s.revision),
    title: str(s.title, 1000),
    createdAt: number(s.createdAt),
    updatedAt: number(s.updatedAt),
    archived: s.archived,
    entries,
  };
}
export function parseHistory(value: unknown): HistoryData {
  const d = object(value, ['version', 'epoch', 'sessions', 'deleted']);
  if (
    d.version !== 1 ||
    !Array.isArray(d.sessions) ||
    d.sessions.length > MAX_HISTORY_SESSIONS ||
    !Array.isArray(d.deleted)
  )
    return fail();
  const sessions = d.sessions.map(parseHistorySession);
  if (new Set(sessions.map((s) => s.id)).size !== sessions.length)
    return fail();
  const data: HistoryData = {
    version: 1,
    epoch: id(d.epoch),
    sessions,
    deleted: d.deleted.map(id),
  };
  if (bytes(data) > MAX_HISTORY_BYTES)
    throw new Error('历史超过 2MiB，请先清理记录。');
  return data;
}
export function createHistoryRepository(historyStorage: {
  read(): Promise<unknown>;
  write(data: HistoryData): Promise<void>;
  key(): Promise<string | readonly string[]>;
}) {
  let queue: Promise<unknown> = Promise.resolve();
  async function run(command: HistoryCommand): Promise<HistoryData> {
    if (command.action === 'clear') {
      const data: HistoryData = {
        version: 1,
        epoch: crypto.randomUUID(),
        sessions: [],
        deleted: [],
      };
      await historyStorage.write(data);
      return data;
    }
    const raw = await historyStorage.read();
    const data: HistoryData =
      raw === undefined
        ? { version: 1, epoch: crypto.randomUUID(), sessions: [], deleted: [] }
        : parseHistory(raw);
    // Persist the initial generation so independent tabs share the same epoch.
    if (raw === undefined) await historyStorage.write(data);
    if (command.action === 'read') return data;
    if (command.epoch !== data.epoch)
      throw new Error('历史已在其他标签清空，请重新读取；旧记录不会恢复。');
    if (command.action === 'resume') {
      const old = data.sessions.find((s) => s.id === command.id);
      if (!old || data.deleted.includes(command.id))
        throw new Error('此会话已被删除，请重新选择会话。');
      if (old.revision !== command.revision)
        throw new Error('会话已在其他标签更新，请重新读取后继续。');
      // Claim only the conversation, never a recovered execution approval.
      // Old owners can no longer overwrite a continued conversation.
      old.owner = id(command.owner);
      old.revision++;
      old.archived = false;
    } else if (command.action === 'delete') {
      data.sessions = data.sessions.filter((s) => s.id !== command.id);
      if (!data.deleted.includes(command.id)) data.deleted.push(id(command.id));
    } else if (command.action === 'put') {
      const s = parseHistorySession(command.session);
      if (data.deleted.includes(s.id))
        throw new Error('此会话已被删除，不能恢复旧记录。');
      const old = data.sessions.find((item) => item.id === s.id);
      if (!old && !command.create)
        throw new Error('此会话不存在，请新建会话。');
      if (old && (old.owner !== s.owner || (old.archived && !s.archived)))
        throw new Error('会话已在其他标签继续，请重新读取后继续。');
      if (old && old.revision >= s.revision) return data;
      const stored = await historyStorage.key();
      const keys = (typeof stored === 'string' ? [stored] : stored).filter(
        Boolean,
      );
      if (s.entries.some((e) => keys.some((key) => e.text.includes(key))))
        throw new Error('请勿在管理请求中包含 API Key。');
      // Whitelist fields above; redact local query/operation descriptions too.
      if (keys.length) {
        const redact = (v: string) =>
          keys.reduce(
            (text, key) => text.replaceAll(key, '[敏感内容已隐藏]'),
            v,
          );
        s.title = redact(s.title);
        s.entries = s.entries.map((e) => ({
          ...e,
          title: redact(e.title),
          lines: e.lines.map(redact),
          error: redact(e.error),
          note: redact(e.note),
          ...(e.message !== undefined ? { message: redact(e.message) } : {}),
          ...(e.reasoning !== undefined
            ? {
                reasoning: redact(e.reasoning).slice(
                  0,
                  AI_HISTORY_REASONING_LIMIT,
                ),
              }
            : {}),
          ...(e.overview
            ? { overview: mapAiOverviewText(e.overview, redact) }
            : {}),
          ...(e.options
            ? {
                options: e.options.map((option) => ({
                  ...option,
                  title: redact(option.title),
                  summary: redact(option.summary),
                  prompt: redact(option.prompt),
                })),
              }
            : {}),
          ...(e.suggestions
            ? {
                suggestions: e.suggestions.map(({ label, prompt }) => ({
                  label: redact(label),
                  prompt: redact(prompt),
                })),
              }
            : {}),
          ...(e.steps
            ? {
                steps: e.steps.map((step) => {
                  const safe: HistoryStepItem = { title: redact(step.title) };
                  for (const field of stepTextFields) {
                    const value = step[field];
                    if (value !== undefined) safe[field] = redact(value);
                  }
                  if (step.dependsOn)
                    safe.dependsOn = step.dependsOn.map(redact);
                  return safe;
                }),
              }
            : {}),
        }));
      }
      data.sessions = [
        ...data.sessions.filter((item) => item.id !== s.id),
        s,
      ].sort((a, b) => b.updatedAt - a.updatedAt);
      let size = bytes(data);
      while (
        data.sessions.length > MAX_HISTORY_SESSIONS ||
        size > MAX_HISTORY_BYTES
      ) {
        const last = data.sessions.length - 1;
        const oldest = data.sessions[last]!.id === s.id ? last - 1 : last;
        if (oldest < 0)
          throw new Error('当前会话超过 2 MiB，无法保存；原历史未被删除。');
        const [evicted] = data.sessions.splice(oldest, 1);
        // Every removed session also removes one comma from the JSON array.
        size -= bytes(evicted!) + 1;
      }
    } else return fail();
    const checked = parseHistory(data);
    await historyStorage.write(checked);
    return checked;
  }
  return (command: HistoryCommand) => {
    const result = queue.then(() => run(command));
    queue = result.catch(() => {});
    return result;
  };
}

export type MultiStepState =
  'waiting' | 'running' | 'completed' | 'failed' | 'not_run' | 'unknown';
export interface MultiStepOutcome {
  state: MultiStepState;
  at: number | null;
  message: string;
}
const stepStatusKeys: Record<MultiStepState, MessageKey> = {
  waiting: 'ai.multi.waiting',
  running: 'ai.multi.running',
  completed: 'ai.multi.completed',
  failed: 'ai.assistant.state.failed',
  not_run: 'ai.assistant.state.notRun',
  unknown: 'ai.multi.unknown',
};
export function multiStepLabel(
  state: MultiStepState,
  language: AppLanguage = 'zh-CN',
) {
  return translate(language, stepStatusKeys[state]);
}

// v1 used human-readable labels before structured step snapshots.
export function historyStepStatus(value: string, language: AppLanguage) {
  const key = Object.values(stepStatusKeys).find(
    (key) => translate('zh-CN', key) === value,
  );
  return key ? translate(language, key) : value;
}
// Old v1 records include localized execution messages next to the status.
const legacyExecutionKeys: MessageKey[] = [
  'ai.multi.verified',
  'ai.multi.bookmarkVerified',
  'ai.multi.complete',
  'ai.multi.interrupted',
  'ai.multi.bookmarkFailed',
  'ai.multi.bookmarkStart',
  'ai.multi.revoked',
  'ai.multi.start',
  'ai.multi.conflict',
  'ai.multi.changed',
  'ai.multi.notSaved',
  'ai.multi.mismatch',
  'ai.multi.readFailed',
  'ai.multi.stopped',
  'ai.multi.history',
  'ai.multi.saveIssue',
  'ai.multi.status',
];
export function historyExecutionMessage(
  text: string,
  language: AppLanguage,
): string {
  if (language !== 'en') return text;
  const message = (value: string) => {
    const key = legacyExecutionKeys.find(
      (key) => translate('zh-CN', key) === value,
    );
    return key ? translate(language, key) : value;
  };
  const progress = /^已完成 (\d+)\/(\d+) 项。(.*)$/u.exec(text);
  if (progress)
    return translate(language, 'ai.multi.progress', {
      done: progress[1]!,
      total: progress[2]!,
      message: message(progress[3]!),
    });
  const catalog = /^本地目录较长，本次已发送 (\d+) 个网站。$/u.exec(text);
  if (catalog)
    return translate(language, 'ai.saved.catalog', { count: catalog[1]! });
  return message(text);
}

export function multiHistoryLines(
  preview: AiPreview,
  outcomes: MultiStepOutcome[] | undefined,
  state: string,
  language: AppLanguage = 'zh-CN',
) {
  if (preview.kind !== 'multi') return preview.lines;
  const t = (key: MessageKey) => translate(language, key);
  return [
    translate(language, 'ai.multi.count', { count: preview.total }),
    ...preview.steps!.flatMap((step, index) => {
      const outcome = outcomes?.[index];
      return [
        translate(language, 'ai.multi.step', {
          index: index + 1,
          title:
            language === 'en'
              ? aiActionLabel(
                  step.action,
                  t,
                  localizedActionTitle(step.title, t),
                )
              : step.title,
        }),
        translate(language, 'ai.multi.state', {
          state: multiStepLabel(
            outcome?.state ?? (state === 'running' ? 'unknown' : 'not_run'),
            language,
          ),
        }),
        ...(outcome?.at
          ? [
              translate(language, 'ai.multi.time', {
                time: new Date(outcome.at).toISOString(),
              }),
            ]
          : []),
        ...(outcome?.message
          ? [historyExecutionMessage(outcome.message, language)]
          : []),
        translate(language, 'ai.multi.dependencies', {
          steps:
            step.dependsOn.join(language === 'en' ? ', ' : '、') ||
            translate(language, 'ai.multi.none'),
        }),
        ...step.lines,
      ];
    }),
  ];
}
