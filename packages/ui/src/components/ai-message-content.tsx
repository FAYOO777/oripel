import { useState, type ReactNode } from 'react';
import { ChevronRight } from 'lucide-react';
import type { AiSitePreview } from '@oripel/core/ai';
import { Button } from './button';
import { WebsiteIcon } from './website-icon';
import { useI18n } from '../lib/use-i18n';
import type { MessageKey } from '@oripel/core/i18n';
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from './collapsible';

/** Presentation only: every original value remains visible in current plans. */
export function AiMessageLines({
  lines,
  fields = false,
  sitePreview,
  hideSuggestedBadge = false,
}: {
  lines: string[];
  fields?: boolean;
  sitePreview?: AiSitePreview | undefined;
  hideSuggestedBadge?: boolean;
}) {
  const { t } = useI18n();
  const labelText = (label: string) => {
    const keys: Record<string, MessageKey> = {
      网址: 'ai.message.url',
      网站名称: 'ai.message.siteName',
    };
    return keys[label] ? t(keys[label]) : label;
  };
  return (
    <div
      className={
        fields ? '@container/fields space-y-1.5' : 'space-y-2.5 type-reading'
      }
    >
      {lines.map((line, index) => {
        const match = fields && line.match(/^([^：\n]{1,16})：(.*)$/u);
        if (!match)
          return (
            <p
              key={index}
              className="whitespace-pre-wrap [overflow-wrap:anywhere]"
            >
              {line}
            </p>
          );
        const label = match[1]!;
        const value = match[2]!;
        const isUrl = label === '网址' && /^https?:\/\//iu.test(value);
        return (
          <dl
            key={index}
            className="grid grid-cols-1 gap-x-3 gap-y-0.5 @[22rem]/fields:grid-cols-[minmax(0,5.5rem)_minmax(0,1fr)]"
          >
            <dt className="type-meta leading-[1.5714285714] text-muted-foreground">
              {labelText(label)}：
            </dt>
            <dd className="min-w-0 type-body whitespace-pre-wrap [overflow-wrap:anywhere]">
              {label === '网站名称' && sitePreview ? (
                <span className="inline-flex items-center gap-2">
                  <WebsiteIcon
                    site={{ name: sitePreview.name, logo: sitePreview.logo }}
                    className="size-4 shrink-0 text-foreground"
                  />
                  <span>{value}</span>
                </span>
              ) : isUrl ? (
                <span className="inline-flex flex-wrap items-center gap-2">
                  <a
                    href={value}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="underline underline-offset-2 hover:text-foreground"
                  >
                    {value}
                  </a>
                  {sitePreview?.suggestedUrl && !hideSuggestedBadge && (
                    <span className="inline-flex items-center rounded-md border border-amber-500/40 bg-amber-500/10 px-1.5 py-0.5 type-meta font-medium text-amber-700 dark:text-amber-300">
                      {t('ai.preview.suggestedUrl')}
                    </span>
                  )}
                </span>
              ) : (
                value
              )}
            </dd>
          </dl>
        );
      })}
    </div>
  );
}

export function AiPlanDisclosure({
  collapsed,
  summary,
  children,
  onExplore,
}: {
  collapsed: boolean;
  summary: ReactNode;
  children: ReactNode;
  onExplore?: () => void;
}) {
  const [expanded, setExpanded] = useState(false);
  if (!collapsed)
    return (
      <div className="space-y-3">
        {summary}
        {children}
      </div>
    );
  return (
    <Collapsible
      open={expanded}
      onOpenChange={(next) => {
        onExplore?.();
        setExpanded(next);
      }}
      className="space-y-2"
    >
      <CollapsibleTrigger asChild>
        <Button
          variant="ghost"
          className="min-h-8 h-auto w-full justify-start gap-2 whitespace-normal p-0 text-left type-body hover:bg-transparent [&[data-state=open]>svg]:rotate-90"
        >
          <ChevronRight className="shrink-0" />
          {summary}
        </Button>
      </CollapsibleTrigger>
      <CollapsibleContent className="space-y-3">{children}</CollapsibleContent>
    </Collapsible>
  );
}

export function AiSettledDisclosure({
  summary,
  children,
  onExplore,
}: {
  summary: ReactNode;
  children: ReactNode;
  onExplore?: () => void;
}) {
  const { t } = useI18n();
  const [expanded, setExpanded] = useState(false);
  return (
    <Collapsible
      open={expanded}
      onOpenChange={(next) => {
        if (next) onExplore?.();
        setExpanded(next);
      }}
    >
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0 flex-1">{summary}</div>
        <CollapsibleTrigger asChild>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="h-7 shrink-0 border-0 px-2.5 shadow-none type-meta text-muted-foreground hover:text-foreground"
          >
            {expanded ? t('ai.message.collapse') : t('ai.message.details')}
          </Button>
        </CollapsibleTrigger>
      </div>
      <CollapsibleContent className="mt-3 space-y-3 border-t border-border/50 pt-3">
        {children}
      </CollapsibleContent>
    </Collapsible>
  );
}
