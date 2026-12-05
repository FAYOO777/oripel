import { isAiModelId } from './ai-providers';

export const AI_USAGE_KEY = 'oripel:ai-usage:v1';

export interface AiReplyMetrics {
  durationMs: number;
  promptTokens?: number;
  completionTokens?: number;
  reasoningTokens?: number;
  cachedTokens?: number;
  totalTokens?: number;
  model?: string;
}

export interface AiUsageTotals {
  requests: number;
  durationMs: number;
  promptTokens: number;
  completionTokens: number;
  reasoningTokens: number;
  totalTokens: number;
}

type AiUsageDay = AiUsageTotals & { models?: Record<string, AiUsageTotals> };
export type AiUsageData = Record<string, AiUsageDay>;
export type AiUsageRange = '7d' | '30d' | '180d';

export interface AiUsageService {
  read(): Promise<AiUsageData>;
  record(metrics: AiReplyMetrics): Promise<void>;
  clear(): Promise<void>;
  subscribe(listener: () => void): () => void;
}

const count = (value: unknown): value is number =>
  typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;

const metricKeys = [
  'promptTokens',
  'completionTokens',
  'reasoningTokens',
  'cachedTokens',
  'totalTokens',
] as const;

export function parseAiReplyMetrics(
  value: unknown,
): AiReplyMetrics | undefined {
  const fields = record(value);
  if (!fields || !count(fields.durationMs)) return;
  const result: AiReplyMetrics = { durationMs: fields.durationMs };
  for (const name of metricKeys) {
    if (count(fields[name])) result[name] = fields[name];
  }
  if (isAiModelId(fields.model)) result.model = fields.model;
  return result;
}

export function measureAiReply(
  durationMs: number,
  rawUsage: unknown,
): AiReplyMetrics {
  const usage = record(rawUsage);
  const promptTokens = usage?.prompt_tokens;
  const completionTokens = usage?.completion_tokens;
  return parseAiReplyMetrics({
    durationMs: Math.round(durationMs),
    promptTokens,
    completionTokens,
    reasoningTokens: record(usage?.completion_tokens_details)?.reasoning_tokens,
    cachedTokens:
      record(usage?.prompt_tokens_details)?.cached_tokens ??
      usage?.prompt_cache_hit_tokens,
    totalTokens:
      usage?.total_tokens ??
      (count(promptTokens) && count(completionTokens)
        ? promptTokens + completionTokens
        : undefined),
  })!;
}

function record(value: unknown): Record<string, unknown> | undefined {
  if (value && typeof value === 'object' && !Array.isArray(value))
    return value as Record<string, unknown>;
}

function zeroUsage(): AiUsageTotals {
  return {
    requests: 0,
    durationMs: 0,
    promptTokens: 0,
    completionTokens: 0,
    reasoningTokens: 0,
    totalTokens: 0,
  };
}

type UsageField = keyof AiUsageTotals;
const usageFields = Object.keys(zeroUsage()) as UsageField[];

function parseTotals(value: unknown): AiUsageTotals | undefined {
  const raw = record(value);
  if (!raw) return;
  const totals = zeroUsage();
  for (const field of usageFields) {
    if (!count(raw[field])) return;
    totals[field] = raw[field];
  }
  return totals;
}

function addUsage(target: AiUsageTotals, source: Partial<AiUsageTotals>) {
  for (const field of usageFields) target[field] += source[field] ?? 0;
}

function localDate(date: Date) {
  return [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, '0'),
    String(date.getDate()).padStart(2, '0'),
  ].join('-');
}

function daysFrom(today: Date, length: number) {
  const cursor = new Date(
    today.getFullYear(),
    today.getMonth(),
    today.getDate(),
    12,
  );
  cursor.setDate(cursor.getDate() - length + 1);
  return Array.from({ length }, () => {
    const key = localDate(cursor);
    const monday = cursor.getDay() === 1;
    cursor.setDate(cursor.getDate() + 1);
    return { key, monday };
  });
}

const retention = 180;

export function parseAiUsage(value: unknown, today = new Date()): AiUsageData {
  const raw = record(value);
  if (!raw) return {};
  const data: AiUsageData = {};
  for (const { key } of daysFrom(today, retention)) {
    if (!Object.hasOwn(raw, key)) continue;
    const bucket = record(raw[key]);
    const parsed = parseTotals(bucket);
    if (!parsed) return {};
    const models = Object.entries(record(bucket?.models) ?? {}).flatMap(
      ([model, value]) => {
        const total = parseTotals(value);
        return isAiModelId(model) && total ? [[model, total] as const] : [];
      },
    );
    data[key] = models.length
      ? { ...parsed, models: Object.fromEntries(models) }
      : parsed;
  }
  return data;
}

export function createAiUsageRepository(
  usageStore: {
    read(): Promise<unknown>;
    write(data: AiUsageData): Promise<void>;
  },
  now = () => new Date(),
) {
  let queue: Promise<unknown> = Promise.resolve();
  function run<T>(task: () => Promise<T>): Promise<T> {
    const result = queue.then(task);
    queue = result.catch(() => {});
    return result;
  }
  return {
    read: () => run(async () => parseAiUsage(await usageStore.read(), now())),
    record: (value: AiReplyMetrics) =>
      run(async () => {
        const metrics = parseAiReplyMetrics(value);
        if (!metrics) return;
        const today = now();
        const data = parseAiUsage(await usageStore.read(), today);
        const key = localDate(today);
        const bucket: AiUsageDay = data[key] ?? zeroUsage();
        const sample = { ...metrics, requests: 1 };
        addUsage(bucket, sample);
        if (metrics.model) {
          const models = bucket.models ?? {};
          const total = Object.hasOwn(models, metrics.model)
            ? models[metrics.model]!
            : zeroUsage();
          addUsage(total, sample);
          bucket.models = { ...models, [metrics.model]: total };
        }
        data[key] = bucket;
        await usageStore.write(data);
      }),
    clear: () => run(() => usageStore.write({})),
  };
}

export interface AiUsageBucket extends AiUsageTotals {
  start: string;
  end: string;
}

export function summarizeAiUsage(
  data: AiUsageData,
  range: AiUsageRange,
  today = new Date(),
) {
  const totals = zeroUsage();
  const buckets: AiUsageBucket[] = [];
  const days = daysFrom(
    today,
    range === '180d' ? retention : range === '30d' ? 30 : 7,
  );
  for (const { key, monday } of days) {
    let bucket = buckets.at(-1);
    if (!bucket || range !== '180d' || monday) {
      bucket = { start: key, end: key, ...zeroUsage() };
      buckets.push(bucket);
    }
    bucket.end = key;
    const day = data[key];
    if (day) {
      addUsage(bucket, day);
      addUsage(totals, day);
    }
  }
  return { totals, buckets };
}
