import { useEffect, useRef, useState } from 'react';
import {
  summarizeAiUsage,
  type AiUsageBucket,
  type AiUsageData,
  type AiUsageRange,
  type AiUsageService,
} from '@oripel/core/ai-usage';
import { aiUsageFormat } from '../lib/ai-usage-format';
import { useI18n } from '../lib/use-i18n';
import { Button } from './button';
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogTitle,
  DialogTrigger,
} from './dialog';
import { ToggleGroup, ToggleGroupItem } from './toggle-group';

const ranges = [
  ['7d', 'ai.usage.range7d'],
  ['30d', 'ai.usage.range30d'],
  ['180d', 'ai.usage.range180d'],
] as const;

const date = (key: string) => new Date(key + 'T12:00:00');

function AiUsageChart({ buckets }: { buckets: AiUsageBucket[] }) {
  const i18n = useI18n();
  const { t, language } = i18n;
  const format = aiUsageFormat(i18n);
  const longDate = new Intl.DateTimeFormat(language, { dateStyle: 'medium' });
  const tickDate = new Intl.DateTimeFormat(language, {
    month: 'numeric',
    day: 'numeric',
  });
  const [hover, setHover] = useState<number>();
  const [focus, setFocus] = useState<number>();
  const barRefs = useRef<(SVGGElement | null)[]>([]);
  const recent = buckets.reduce(
    (latest, bucket, index) => (bucket.requests > 0 ? index : latest),
    0,
  );
  const selected = hover ?? focus ?? recent;
  const width = 560;
  const height = 120;
  const step = width / buckets.length;
  const max = Math.max(1, ...buckets.map((bucket) => bucket.totalTokens));
  const ticks = [0, Math.floor(buckets.length / 2), buckets.length - 1];

  function describe(bucket: AiUsageBucket) {
    const start = date(bucket.start);
    const period =
      bucket.start === bucket.end
        ? longDate.format(start)
        : longDate.formatRange(start, date(bucket.end));
    return {
      period,
      values: [
        t('ai.usage.requestDetail', { value: format.number(bucket.requests) }),
        t('ai.usage.totalDetail', { value: format.tokens(bucket.totalTokens) }),
        format.breakdown(bucket),
        t('ai.usage.averageDetail', {
          value: bucket.requests
            ? format.duration(bucket.durationMs / bucket.requests)
            : '—',
        }),
      ].join(' · '),
    };
  }

  const detail = describe(buckets[selected]!);
  return (
    <div className="min-w-0">
      <svg
        role="group"
        aria-label={t('ai.usage.chart')}
        viewBox={`0 0 ${width} ${height}`}
        preserveAspectRatio="none"
        className="block h-32 w-full overflow-visible"
        onMouseLeave={() => setHover(undefined)}
      >
        {[1, height / 2, height - 1].map((y) => (
          <line
            key={y}
            x1="0"
            x2={width}
            y1={y}
            y2={y}
            stroke="var(--border)"
            vectorEffect="non-scaling-stroke"
          />
        ))}
        {buckets.map((bucket, index) => {
          const bar = describe(bucket);
          const barHeight = Math.max(
            1.5,
            ((height - 4) * bucket.totalTokens) / max,
          );
          const x = index * step;
          const barWidth = Math.min(20, step * 0.42);
          return (
            <g
              key={bucket.start}
              ref={(element) => {
                barRefs.current[index] = element;
              }}
              role="img"
              aria-label={`${bar.period} · ${bar.values}`}
              tabIndex={(focus ?? recent) === index ? 0 : -1}
              data-ai-usage-bucket=""
              className="outline-none focus-visible:[&>.usage-focus]:stroke-ring"
              onMouseEnter={() => setHover(index)}
              onFocus={() => {
                setHover(undefined);
                setFocus(index);
              }}
              onClick={(event) => event.currentTarget.focus()}
              onKeyDown={(event) => {
                const next =
                  event.key === 'ArrowLeft'
                    ? index - 1
                    : event.key === 'ArrowRight'
                      ? index + 1
                      : event.key === 'Home'
                        ? 0
                        : event.key === 'End'
                          ? buckets.length - 1
                          : undefined;
                if (next === undefined) return;
                event.preventDefault();
                barRefs.current[
                  Math.max(0, Math.min(next, buckets.length - 1))
                ]?.focus();
              }}
            >
              <rect
                x={x}
                y="1"
                width={step}
                height={height - 2}
                rx="2"
                fill={selected === index ? 'var(--muted)' : 'transparent'}
                opacity={0.45}
              />
              <rect
                className="usage-focus"
                x={x + (step - barWidth) / 2}
                y={height - 2 - barHeight}
                width={barWidth}
                height={barHeight}
                rx="1.5"
                fill={
                  bucket.totalTokens
                    ? 'var(--primary)'
                    : 'var(--muted-foreground)'
                }
                opacity={selected === index ? 1 : 0.62}
                strokeWidth="2"
                vectorEffect="non-scaling-stroke"
              />
            </g>
          );
        })}
      </svg>
      <div
        className="mt-1 grid grid-cols-3 type-meta tabular-nums text-muted-foreground"
        data-ai-usage-axis=""
        aria-hidden="true"
      >
        {ticks.map((index, position) => (
          <span
            key={index}
            className={
              position === 0
                ? 'text-left'
                : position === 1
                  ? 'text-center'
                  : 'text-right'
            }
          >
            {tickDate.format(date(buckets[index]!.start))}
          </span>
        ))}
      </div>
      <div className="mt-3 min-w-0 space-y-0.5 border-t border-border pt-2.5 type-meta [overflow-wrap:anywhere]">
        <p className="font-semibold tabular-nums">{detail.period}</p>
        <p className="tabular-nums text-muted-foreground">{detail.values}</p>
      </div>
    </div>
  );
}

export function AiUsageSettings({
  service,
  visible,
}: {
  service: AiUsageService;
  visible: boolean;
}) {
  const i18n = useI18n();
  const { t } = i18n;
  const format = aiUsageFormat(i18n);
  const heading = useRef<HTMLHeadingElement>(null);
  const [range, setRange] = useState<AiUsageRange>('7d');
  const [data, setData] = useState<AiUsageData>();
  const [readFailed, setReadFailed] = useState(false);
  const [clearOpen, setClearOpen] = useState(false);
  const [clearing, setClearing] = useState(false);
  const [clearFailed, setClearFailed] = useState(false);
  const cleared = useRef(false);

  useEffect(() => {
    if (!visible) return;
    let revision = 0;
    const refresh = () => {
      const started = ++revision;
      void service.read().then(
        (next) => {
          if (started !== revision) return;
          setData(next);
          setReadFailed(false);
        },
        () => {
          if (started === revision) setReadFailed(true);
        },
      );
    };
    const unsubscribe = service.subscribe(refresh);
    refresh();
    return () => {
      revision++;
      unsubscribe();
    };
  }, [service, visible]);

  async function clear() {
    if (clearing) return;
    setClearing(true);
    setClearFailed(false);
    try {
      await service.clear();
      cleared.current = true;
      setClearOpen(false);
    } catch {
      setClearFailed(true);
    } finally {
      setClearing(false);
    }
  }

  const { buckets, totals } = summarizeAiUsage(data ?? {}, range);
  return (
    <section aria-labelledby="ai-usage-title">
      <div className="settings-section-head">
        <h2
          ref={heading}
          tabIndex={-1}
          id="ai-usage-title"
          className="type-section-title"
        >
          {t('ai.usage.title')}
        </h2>
      </div>
      <div className="settings-group">
        <div className="settings-group-row space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <ToggleGroup
              type="single"
              aria-label={t('ai.usage.range')}
              variant="outline"
              size="sm"
              value={range}
              onValueChange={(value) => {
                const match = ranges.find(([key]) => key === value);
                if (match) setRange(match[0]);
              }}
              className="max-w-full flex-wrap"
            >
              {ranges.map(([key, label]) => (
                <ToggleGroupItem
                  key={key}
                  value={key}
                  className="px-2 type-meta"
                >
                  {t(label)}
                </ToggleGroupItem>
              ))}
            </ToggleGroup>
            <Dialog
              open={clearOpen && visible}
              onOpenChange={(open) => {
                if (clearing) return;
                setClearFailed(false);
                setClearOpen(open);
              }}
            >
              <DialogTrigger asChild>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  disabled={!data || !Object.keys(data).length}
                >
                  {t('ai.usage.clear')}
                </Button>
              </DialogTrigger>
              <DialogContent
                showCloseButton={false}
                onCloseAutoFocus={(event) => {
                  if (!cleared.current) return;
                  event.preventDefault();
                  cleared.current = false;
                  heading.current?.focus({ preventScroll: true });
                }}
              >
                <DialogTitle>{t('ai.usage.clear')}</DialogTitle>
                <DialogDescription>
                  {t('ai.usage.clearDescription')}
                </DialogDescription>
                {clearFailed && (
                  <p role="status" className="type-body text-destructive">
                    {t('ai.usage.clearFailed')}
                  </p>
                )}
                <DialogFooter>
                  <DialogClose asChild>
                    <Button type="button" variant="outline" disabled={clearing}>
                      {t('common.cancel')}
                    </Button>
                  </DialogClose>
                  <Button
                    type="button"
                    variant="destructive"
                    disabled={clearing}
                    onClick={() => void clear()}
                  >
                    {t('ai.usage.clear')}
                  </Button>
                </DialogFooter>
              </DialogContent>
            </Dialog>
          </div>
          <dl className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,8rem),1fr))] gap-2.5">
            <div className="min-w-0 rounded-lg bg-muted/45 px-3 py-2">
              <dt className="type-meta text-muted-foreground">
                {t('ai.usage.total')}
              </dt>
              <dd className="type-section-title tabular-nums [overflow-wrap:anywhere]">
                {data ? format.number(totals.totalTokens) : '—'}
              </dd>
              <dd className="type-meta tabular-nums text-muted-foreground">
                {data &&
                  format.breakdown({
                    promptTokens: totals.promptTokens,
                    completionTokens: totals.completionTokens,
                  })}
              </dd>
            </div>
            <div className="min-w-0 rounded-lg bg-muted/45 px-3 py-2">
              <dt className="type-meta text-muted-foreground">
                {t('ai.usage.requests')}
              </dt>
              <dd className="type-section-title tabular-nums [overflow-wrap:anywhere]">
                {data ? format.number(totals.requests) : '—'}
              </dd>
            </div>
            <div className="min-w-0 rounded-lg bg-muted/45 px-3 py-2">
              <dt className="type-meta text-muted-foreground">
                {t('ai.usage.average')}
              </dt>
              <dd className="type-section-title tabular-nums">
                {totals.requests
                  ? format.duration(totals.durationMs / totals.requests)
                  : '—'}
              </dd>
            </div>
          </dl>
          {totals.requests ? (
            <AiUsageChart key={range + buckets[0]!.start} buckets={buckets} />
          ) : (
            <p
              role="status"
              className="rounded-md border border-dashed border-border py-6 text-center type-body text-muted-foreground"
            >
              {t(
                readFailed
                  ? 'ai.usage.unavailable'
                  : data
                    ? 'ai.usage.empty'
                    : 'ai.usage.loading',
              )}
            </p>
          )}
        </div>
      </div>
    </section>
  );
}
